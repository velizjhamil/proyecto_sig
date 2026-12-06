import * as maplibregl from 'maplibre-gl'
import { bbox, distance, point } from '@turf/turf'
import {
  CAMPUS_SITES,
  MAX_CONNECTOR_METERS,
  NEARBY_SERVICE_METERS,
  NEARBY_SERVICE_TYPES,
} from './config'
import { setRouteData } from './map/layers'
import { computeRoute, servicesNearRoute } from './routing/dijkstra'
import { isMobile } from './ui/shell'
import type { Sidebar } from './ui/sidebar'
import type { CampusPlace, CampusSite, LngLat, Origin, OriginKind, Route, RoutingGraph, ServiceFeature } from './types'

interface PlannerHooks {
  closePopup: () => void
  selectPlace: (place: CampusPlace | null) => void
  onSiteDetected?: (site: CampusSite) => void
}

function nearestSite(coordinates: LngLat): { site: CampusSite; meters: number } {
  const target = point(coordinates)
  let best = { site: CAMPUS_SITES[0], meters: Infinity }
  for (const site of CAMPUS_SITES) {
    const meters = distance(target, point(site.center), { units: 'meters' })
    if (meters < best.meters) best = { site, meters }
  }
  return best
}

/** Walking-route state machine: origin (GPS, map pick or campus fallback), destination place and the drawn route. */
export function createRoutePlanner(map: maplibregl.Map, sidebar: Sidebar, hooks: PlannerHooks) {
  let graph: RoutingGraph | null = null
  let services: ServiceFeature[] = []
  let activeSite: CampusSite = CAMPUS_SITES[0]
  let origin: Origin | null = null
  let destination: CampusPlace | null = null
  let picking = false
  let originMarker: maplibregl.Marker | null = null

  const fallbackForSite = (site: CampusSite) => ({
    label: `Probar desde ${site.name}`,
    onClick: () => {
      setPicking(false)
      setOrigin(site.fallbackOrigin.coordinates, site.fallbackOrigin.label, 'campus')
    },
  })

  /** Draws (or moves) the pulsing marker; GPS fixes are blue, simulated origins are cyan. */
  function placeOriginMarker(coordinates: LngLat, label: string, kind: OriginKind) {
    if (!originMarker) {
      const element = document.createElement('div')
      element.className = 'origin-marker'
      element.innerHTML = '<span class="origin-pulse"></span><span class="origin-core"></span>'
      originMarker = new maplibregl.Marker({ element })
    }
    const element = originMarker.setLngLat(coordinates).addTo(map).getElement()
    element.classList.toggle('is-simulated', kind !== 'gps')
    element.title = label
  }

  function setOrigin(coordinates: LngLat, label: string, kind: OriginKind) {
    const { site, meters } = nearestSite(coordinates)
    if (meters > site.radiusMeters) {
      const km = (meters / 1000).toLocaleString('es-BO', { maximumFractionDigits: 1 })
      if (kind === 'gps') {
        // Keep the real position visible even though the campus path network cannot route from it.
        placeOriginMarker(coordinates, label, kind)
        map.flyTo({ center: coordinates, zoom: 15, pitch: 0, bearing: 0, duration: 1400, essential: true })
        sidebar.showNotice(
          `Te encontramos a ${km} km de la sede más cercana: fuera del alcance de los senderos.`,
          'warning',
          fallbackForSite(activeSite),
        )
      } else {
        sidebar.showNotice(`Ese punto está a ${km} km de la sede más cercana. Elige un punto dentro del campus.`, 'warning')
      }
      return
    }
    if (site.id !== activeSite.id) {
      activeSite = site
      hooks.onSiteDetected?.(site)
    }
    origin = { coordinates, label, kind }
    placeOriginMarker(coordinates, label, kind)
    sidebar.setRouteStatus(origin, destination)
    if (destination) {
      calculateRoute()
    } else {
      sidebar.showNotice(kind === 'gps'
        ? 'Ubicación lista. Ahora elige un destino en la lista o en el mapa.'
        : 'Inicio listo. Ahora elige un destino en la lista o en el mapa.')
      map.flyTo({ center: coordinates, zoom: Math.max(map.getZoom(), 17.2), duration: 1200, essential: true })
    }
  }

  function locateUser() {
    if (!('geolocation' in navigator)) {
      sidebar.showNotice('Tu navegador no permite obtener la ubicación. Elige un punto en el mapa.', 'warning', fallbackForSite(activeSite))
      return
    }
    if (!window.isSecureContext) {
      sidebar.showNotice('La ubicación solo funciona con HTTPS o en localhost.', 'warning', fallbackForSite(activeSite))
      return
    }
    setPicking(false)
    sidebar.setLocating(true)
    sidebar.showNotice('Buscando tu ubicación…')
    sidebar.setOpen(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        sidebar.setLocating(false)
        setOrigin([coords.longitude, coords.latitude], `Mi ubicación (±${Math.round(coords.accuracy)} m)`, 'gps')
      },
      error => {
        sidebar.setLocating(false)
        const reasons: Record<number, string> = {
          [error.PERMISSION_DENIED]: 'Permiso de ubicación denegado. Actívalo en la configuración del navegador.',
          [error.POSITION_UNAVAILABLE]: 'Ubicación no disponible: el dispositivo no pudo determinar dónde estás.',
          [error.TIMEOUT]: 'Tiempo agotado: la búsqueda de ubicación tardó más de 10 segundos.',
        }
        sidebar.showNotice(reasons[error.code] ?? `No se pudo obtener tu ubicación (${error.message}).`, 'warning', fallbackForSite(activeSite))
      },
      // Network/Wi-Fi positioning answers fast on laptops and desktops without GPS.
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }

  function setPicking(active: boolean) {
    if (picking === active) return
    picking = active
    sidebar.setPicking(active)
    map.getCanvas().style.cursor = active ? 'crosshair' : ''
    if (active) {
      hooks.closePopup()
      sidebar.showNotice('Haz clic en el mapa para marcar el punto de inicio (Esc para cancelar).')
      if (isMobile()) sidebar.setOpen(false)
    } else if (sidebar.noticeText().startsWith('Haz clic')) {
      sidebar.showNotice(null)
    }
  }

  /**
   * cameraForBounds frames the bounds as seen from above; with a tilted camera the near
   * end of the route is magnified and can fall outside the view, so zoom out by pitch.
   */
  function fitRoute(route: Route) {
    const [minX, minY, maxX, maxY] = bbox(route.full)
    const leftPadding = !isMobile() && sidebar.isOpen() ? 396 : 70
    const camera = map.cameraForBounds([[minX, minY], [maxX, maxY]], {
      padding: isMobile() ? { top: 60, bottom: 90, left: 30, right: 70 } : { top: 70, bottom: 90, left: leftPadding, right: 80 },
      bearing: map.getBearing(),
    })
    if (!camera?.zoom) return
    const pitchCompensation = (map.getPitch() / 60) * 0.7
    map.flyTo({ ...camera, zoom: Math.min(18.5, camera.zoom - pitchCompensation), pitch: map.getPitch(), duration: 1200, essential: true })
  }

  function calculateRoute() {
    if (!origin || !destination) return
    if (!graph) {
      sidebar.showNotice('La red de senderos aún no está cargada. Intenta de nuevo en unos segundos.', 'warning')
      return
    }
    const route = computeRoute(graph, origin.coordinates, destination.coordinates)
    if (!route) {
      const originSite = nearestSite(origin.coordinates).site
      const destSite = CAMPUS_SITES.find(site => site.id === destination?.siteId) ?? activeSite
      if (originSite.id !== destSite.id) {
        sidebar.showNotice(
          `El origen está en ${originSite.name} y el destino en ${destSite.name}.`,
          'warning',
          fallbackForSite(destSite),
        )
      } else {
        sidebar.showNotice(
          `El punto quedó a más de ${MAX_CONNECTOR_METERS} m de un sendero o calle conectada. Elige un punto más cercano a la red.`,
          'warning',
        )
      }
      return
    }
    const nearby = servicesNearRoute(route, services, NEARBY_SERVICE_TYPES, NEARBY_SERVICE_METERS)
    setRouteData(map, route)
    hooks.closePopup()
    hooks.selectPlace(destination)
    sidebar.showRouteSummary(route, nearby, origin, destination)
    sidebar.showNotice(null)
    // On phones the summary lives in the stacked panel above the map.
    if (isMobile()) sidebar.setOpen(true)
    fitRoute(route)
  }

  function routeTo(place: CampusPlace) {
    destination = place
    sidebar.setRouteStatus(origin, destination)
    if (!origin) {
      hooks.closePopup()
      hooks.selectPlace(place)
      sidebar.showNotice(
        `Elige desde dónde sales para llegar a ${place.title}:`,
        'info',
        { label: 'Usar mi ubicación ahora', onClick: locateUser },
      )
      sidebar.setOpen(true)
      return
    }
    calculateRoute()
  }

  function clearRoute() {
    destination = null
    setRouteData(map, null)
    sidebar.hideRouteSummary()
    hooks.selectPlace(null)
    sidebar.setRouteStatus(origin, destination)
    sidebar.showNotice(null)
  }

  function setNetwork(nextGraph: RoutingGraph, nextServices: ServiceFeature[]) {
    graph = nextGraph
    services = nextServices
  }

  map.on('click', event => {
    if (!picking) return
    setPicking(false)
    setOrigin([event.lngLat.lng, event.lngLat.lat], 'Punto elegido en el mapa', 'mapa')
  })
  document.addEventListener('keydown', event => { if (event.key === 'Escape') setPicking(false) })

  return {
    setNetwork,
    setSite(site: CampusSite) { activeSite = site },
    getSite: () => activeSite,
    getOrigin: () => origin,
    routeTo,
    clearRoute,
    locateUser,
    togglePicking: () => setPicking(!picking),
    isPicking: () => picking,
  }
}
