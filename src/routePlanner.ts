import * as maplibregl from 'maplibre-gl'
import { bbox, distance, point } from '@turf/turf'
import { CAMPUS_CENTER, MAX_METERS_FROM_CAMPUS, NEARBY_SERVICE_METERS, NEARBY_SERVICE_TYPES } from './config'
import { setRouteData } from './map/layers'
import { computeRoute, servicesNearRoute } from './routing/dijkstra'
import { isMobile } from './ui/shell'
import type { Sidebar } from './ui/sidebar'
import type { EntranceFeature, LngLat, OfficeFeature, Origin, OriginKind, Route, RoutingGraph, ServiceFeature } from './types'

interface PlannerHooks {
  closePopup: () => void
  selectOffice: (sigla: string | null) => void
}

/** Walking-route state machine: origin (GPS, map pick or entrance), destination office and the drawn route. */
export function createRoutePlanner(map: maplibregl.Map, sidebar: Sidebar, hooks: PlannerHooks) {
  let graph: RoutingGraph | null = null
  let services: ServiceFeature[] = []
  let origin: Origin | null = null
  let destination: OfficeFeature | null = null
  let picking = false
  let originMarker: maplibregl.Marker | null = null

  const testFromEntrance = { label: 'Usar entrada del campus para probar', onClick: useCampusEntrance }

  function useCampusEntrance() {
    if (!sidebar.selectFirstEntrance()) {
      sidebar.showNotice('Las entradas del campus aún no están cargadas. Intenta de nuevo en unos segundos.', 'warning')
    }
  }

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
    const metersFromCampus = distance(point(coordinates), point(CAMPUS_CENTER), { units: 'meters' })
    if (metersFromCampus > MAX_METERS_FROM_CAMPUS) {
      const km = (metersFromCampus / 1000).toLocaleString('es-BO', { maximumFractionDigits: 1 })
      if (kind === 'gps') {
        // Keep the real position visible even though the campus path network cannot route from it.
        placeOriginMarker(coordinates, label, kind)
        map.flyTo({ center: coordinates, zoom: 15, pitch: 0, bearing: 0, duration: 1400, essential: true })
        sidebar.showNotice(`Te encontramos a ${km} km del campus: fuera del alcance de los senderos.`, 'warning', testFromEntrance)
      } else {
        sidebar.showNotice(`Ese punto está a ${km} km del campus. Elige un punto dentro del campus o una de sus entradas.`, 'warning')
      }
      return
    }
    origin = { coordinates, label, kind }
    if (kind !== 'entrada') sidebar.clearEntrance()
    placeOriginMarker(coordinates, label, kind)
    sidebar.setRouteStatus(origin, destination)
    if (destination) {
      calculateRoute()
    } else {
      sidebar.showNotice(kind === 'gps'
        ? 'Ubicación encontrada. Ahora abre una oficina y pulsa “Cómo llegar”.'
        : 'Inicio listo. Ahora abre una oficina y pulsa “Cómo llegar”.')
      map.flyTo({ center: coordinates, zoom: Math.max(map.getZoom(), 17.5), duration: 1200, essential: true })
    }
  }

  function locateUser() {
    if (!('geolocation' in navigator)) {
      sidebar.showNotice('Tu navegador no permite obtener la ubicación. Elige una entrada del campus o un punto en el mapa.', 'warning', testFromEntrance)
      return
    }
    if (!window.isSecureContext) {
      sidebar.showNotice('La ubicación solo funciona con HTTPS o en localhost. Abre la app desde una dirección segura o elige una entrada del campus.', 'warning', testFromEntrance)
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
          [error.PERMISSION_DENIED]: 'Permiso de ubicación denegado. Actívalo en la configuración del navegador (icono junto a la dirección).',
          [error.POSITION_UNAVAILABLE]: 'Ubicación no disponible: el dispositivo no pudo determinar dónde estás (revisa el Wi-Fi o los servicios de ubicación del sistema).',
          [error.TIMEOUT]: 'Tiempo agotado: la búsqueda de ubicación tardó más de 10 segundos.',
        }
        sidebar.showNotice(reasons[error.code] ?? `No se pudo obtener tu ubicación (${error.message}).`, 'warning', testFromEntrance)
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
    const camera = map.cameraForBounds([[minX, minY], [maxX, maxY]], {
      padding: isMobile() ? { top: 60, bottom: 90, left: 30, right: 70 } : { top: 70, bottom: 90, left: 70, right: 80 },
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
    const route = computeRoute(graph, origin.coordinates, destination.geometry.coordinates as LngLat)
    if (!route) {
      sidebar.showNotice('No se encontró un camino por los senderos entre esos puntos.', 'warning')
      return
    }
    const nearby = servicesNearRoute(route, services, NEARBY_SERVICE_TYPES, NEARBY_SERVICE_METERS)
    setRouteData(map, route)
    hooks.closePopup()
    hooks.selectOffice(String(destination.properties.sigla ?? ''))
    sidebar.showRouteSummary(route, nearby, origin, destination)
    sidebar.showNotice(null)
    // On phones the summary lives in the stacked panel above the map.
    if (isMobile()) sidebar.setOpen(true)
    fitRoute(route)
  }

  function routeTo(office: OfficeFeature) {
    destination = office
    sidebar.setRouteStatus(origin, destination)
    if (!origin) {
      hooks.closePopup()
      hooks.selectOffice(String(office.properties.sigla ?? ''))
      sidebar.showNotice('¿Desde dónde sales? Usa “Mi ubicación”, elige un punto en el mapa o una entrada del campus.')
      sidebar.setOpen(true)
      return
    }
    calculateRoute()
  }

  function clearRoute() {
    destination = null
    setRouteData(map, null)
    sidebar.hideRouteSummary()
    hooks.selectOffice(null)
    sidebar.setRouteStatus(origin, destination)
    sidebar.showNotice(null)
  }

  function setNetwork(nextGraph: RoutingGraph, nextServices: ServiceFeature[]) {
    graph = nextGraph
    services = nextServices
    sidebar.setEntrances(services.filter((feature): feature is EntranceFeature =>
      feature.geometry?.type === 'Point' && feature.properties?.tipo === 'entrada'))
  }

  map.on('click', event => {
    if (!picking) return
    setPicking(false)
    setOrigin([event.lngLat.lng, event.lngLat.lat], 'Punto elegido en el mapa', 'mapa')
  })
  document.addEventListener('keydown', event => { if (event.key === 'Escape') setPicking(false) })

  return {
    setNetwork,
    routeTo,
    clearRoute,
    locateUser,
    togglePicking: () => setPicking(!picking),
    setEntranceOrigin(coordinates: LngLat, label: string) {
      setPicking(false)
      setOrigin(coordinates, label, 'entrada')
    },
    isPicking: () => picking,
  }
}
