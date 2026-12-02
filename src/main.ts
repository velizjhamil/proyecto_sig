import './style.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import * as maplibregl from 'maplibre-gl'
// MapLibre 6 loads its worker from a separate file that Vite does not bundle on its own.
// Without it, GeoJSON sources are never parsed and no vector layer renders.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { booleanPointInPolygon, point, pointOnFeature } from '@turf/turf'
import type { Feature, MultiPolygon, Polygon } from 'geojson'
import { CATEGORY_LABELS, HOME_VIEW, SERVICE_LABELS } from './config'
import { BASE_STYLE, INTERACTIVE_LAYERS, addCampusLayers, addOfficeMarkers, highlightBuilding, loadCampusData } from './map/layers'
import { createRoutePlanner } from './routePlanner'
import { buildGraph } from './routing/dijkstra'
import type { CampusData, CampusPlace, LngLat, OfficeFeature, Properties } from './types'
import { createMapControls } from './ui/controls'
import { createPopupContent, resolveFeatureTitle } from './ui/popup'
import { isMobile, renderShell } from './ui/shell'
import { createSidebar } from './ui/sidebar'

maplibregl.setWorkerUrl(workerUrl)

const { mapCard } = renderShell(document.querySelector<HTMLDivElement>('#app')!)

const map = new maplibregl.Map({ container: 'map', style: BASE_STYLE, ...HOME_VIEW, maxPitch: 75 })
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
// The map card resizes while the side panel animates; keep the canvas in sync on every frame.
new ResizeObserver(() => map.resize()).observe(mapCard)

const popup = new maplibregl.Popup({ className: 'light-popup', maxWidth: '320px', offset: 14 })
let places: CampusPlace[] = []
let setActiveMarker: (key: string | null) => void = () => {}

function resolveHostBuilding(office: OfficeFeature, buildings: Feature[]): string | null {
  const explicit = office.properties.edificio
  if (explicit && buildings.some(b => b.properties?.nombre === explicit)) return explicit
  const officePoint = point(office.geometry.coordinates)
  const container = buildings.find(b =>
    (b.geometry?.type === 'Polygon' || b.geometry?.type === 'MultiPolygon')
    && booleanPointInPolygon(officePoint, b as Feature<Polygon | MultiPolygon>))
  return container?.properties?.nombre ? String(container.properties.nombre) : null
}

function buildCampusPlaces(data: CampusData): CampusPlace[] {
  const result: CampusPlace[] = []
  const buildings = data.edificios.features

  data.acreditaciones.features.forEach((feature, index) => {
    if (feature.geometry?.type !== 'Point') return
    const office = feature as OfficeFeature
    const sigla = String(office.properties.sigla ?? office.properties.nombre ?? '')
    const markerKey = String(office.properties.fid ?? office.properties.sigla ?? index)
    const hostBuilding = resolveHostBuilding(office, buildings)
    const floor = office.properties.piso != null ? `Piso ${office.properties.piso}` : ''
    const subtitleParts = [floor, hostBuilding ?? office.properties.edificio ?? ''].filter(Boolean)
    result.push({
      id: `oficina:${markerKey}`,
      kind: 'oficina',
      title: String(office.properties.nombre ?? sigla),
      subtitle: subtitleParts.join(' · ') || 'Oficina de acreditación',
      badge: sigla || 'OFIC',
      coordinates: office.geometry.coordinates as LngLat,
      properties: office.properties,
      buildingName: hostBuilding,
      officeSigla: markerKey,
    })
  })

  buildings.forEach((feature, index) => {
    const nombre = feature.properties?.nombre ? String(feature.properties.nombre) : ''
    if (!nombre) return
    const center = pointOnFeature(feature).geometry.coordinates as LngLat
    const cat = feature.properties?.categoria ? String(feature.properties.categoria) : ''
    const pisos = feature.properties?.pisos ? `${feature.properties.pisos} pisos` : ''
    const subtitle = [CATEGORY_LABELS[cat] ?? 'Edificio', pisos].filter(Boolean).join(' · ')
    result.push({
      id: `edificio:${feature.properties?.fid ?? index}`,
      kind: 'edificio',
      title: nombre,
      subtitle,
      badge: cat === 'faculty' ? 'FAC' : cat === 'laboratory' ? 'LAB' : cat === 'administration' ? 'ADM' : 'EDIF',
      coordinates: center,
      properties: feature.properties ?? {},
      buildingName: nombre,
    })
  })

  data.servicios_punto.features.forEach((feature, index) => {
    if (feature.geometry?.type !== 'Point') return
    const props = feature.properties ?? {}
    const tipo = String(props.tipo ?? '')
    const typeLabel = SERVICE_LABELS[tipo] ?? tipo.replaceAll('_', ' ')
    const title = resolveFeatureTitle(props, typeLabel || 'Servicio')
    result.push({
      id: `servicio-pt:${props.fid ?? index}`,
      kind: 'servicio',
      title,
      subtitle: typeLabel || 'Servicio del campus',
      badge: 'SERV',
      coordinates: feature.geometry.coordinates as LngLat,
      properties: props,
      buildingName: null,
    })
  })

  data.servicios_poligono.features.forEach((feature, index) => {
    const props = feature.properties ?? {}
    const amenity = String(props.amenity ?? '')
    const name = props.name ? String(props.name) : ''
    if (!name && amenity === 'parking') return
    const amenityLabel = SERVICE_LABELS[amenity] ?? amenity.replaceAll('_', ' ')
    const title = resolveFeatureTitle(props, amenityLabel || 'Servicio')
    const center = pointOnFeature(feature).geometry.coordinates as LngLat
    result.push({
      id: `servicio-poly:${props.fid ?? index}`,
      kind: 'servicio',
      title,
      subtitle: amenityLabel || 'Servicio del campus',
      badge: amenity === 'parking' ? 'PARQ' : 'SERV',
      coordinates: center,
      properties: props,
      buildingName: null,
    })
  })

  data.areas_verdes.features.forEach((feature, index) => {
    const props = feature.properties ?? {}
    if (!props.nombre && props.tipo !== 'cancha') return
    const tipo = String(props.tipo ?? 'area_verde')
    const title = resolveFeatureTitle(props, CATEGORY_LABELS[tipo] ?? 'Área verde')
    const center = pointOnFeature(feature).geometry.coordinates as LngLat
    result.push({
      id: `area:${props.fid ?? index}`,
      kind: 'area_verde',
      title,
      subtitle: CATEGORY_LABELS[tipo] ?? 'Área verde',
      badge: tipo === 'cancha' ? 'CANCHA' : 'VERDE',
      coordinates: center,
      properties: props,
      buildingName: null,
    })
  })

  const kindOrder: Record<CampusPlace['kind'], number> = {
    oficina: 0,
    servicio: 1,
    edificio: 2,
    area_verde: 3,
  }
  return result.sort((a, b) =>
    kindOrder[a.kind] - kindOrder[b.kind]
    || a.title.localeCompare(b.title, 'es', { numeric: true, sensitivity: 'base' }))
}

function selectPlace(place: CampusPlace | null) {
  sidebar.setActive(place?.id ?? null)
  setActiveMarker(place?.officeSigla ?? null)
  highlightBuilding(map, place?.buildingName ?? null)
}

function showPlacePopup(place: CampusPlace, coordinates = place.coordinates, offset = 14) {
  const content = createPopupContent(place.properties, () => planner.routeTo(place), place.title)
  popup.setOffset(offset).setLngLat(coordinates).setDOMContent(content).addTo(map)
}

function openPlace(place: CampusPlace) {
  const leftPadding = !isMobile() && sidebar.isOpen() ? 370 : 0
  map.flyTo({
    center: place.coordinates,
    zoom: Math.max(map.getZoom(), 17.8),
    pitch: map.getPitch(),
    bearing: map.getBearing(),
    padding: { top: 0, bottom: 0, left: leftPadding, right: 0 },
    essential: true,
  })
  showPlacePopup(place, place.coordinates, place.kind === 'oficina' ? 46 : 14)
  selectPlace(place)
  if (isMobile()) sidebar.setOpen(false)
}

const sidebar = createSidebar({
  onSelectPlace: openPlace,
  onRoutePlace: place => planner.routeTo(place),
  onLocate: () => planner.locateUser(),
  onTogglePick: () => planner.togglePicking(),
  onClearRoute: () => planner.clearRoute(),
})
const planner = createRoutePlanner(map, sidebar, { closePopup: () => popup.remove(), selectPlace })
const controls = createMapControls(map, mapCard, { onLocate: () => planner.locateUser() })
popup.on('close', () => selectPlace(null))
if (isMobile()) sidebar.setOpen(false)

map.on('load', async () => {
  try {
    const data = await loadCampusData(import.meta.env.BASE_URL)
    addCampusLayers(map, data, controls.getTheme())

    places = buildCampusPlaces(data)
    const offices = data.acreditaciones.features.filter((f): f is OfficeFeature => f.geometry?.type === 'Point')
    setActiveMarker = addOfficeMarkers(map, offices, office => {
      const markerKey = String(office.properties.fid ?? office.properties.sigla ?? '')
      const place = places.find(p => p.kind === 'oficina' && p.officeSigla === markerKey)
      if (place) openPlace(place)
    })
    sidebar.setPlaces(places)
    planner.setNetwork(buildGraph(data.senderos), data.servicios_punto.features)

    map.on('mousemove', event => {
      if (planner.isPicking()) {
        map.getCanvas().style.cursor = 'crosshair'
        return
      }
      const hits = map.queryRenderedFeatures(event.point, { layers: [...INTERACTIVE_LAYERS] })
      map.getCanvas().style.cursor = hits.length ? 'pointer' : ''
    })

    map.on('click', event => {
      if (planner.isPicking()) return
      const hits = map.queryRenderedFeatures(event.point, { layers: [...INTERACTIVE_LAYERS] })
      const hit = hits[0]
      if (!hit) return
      const props = (hit.properties ?? {}) as Properties
      const clickLngLat: LngLat = [event.lngLat.lng, event.lngLat.lat]
      const layerId = hit.layer.id
      const fid = props.fid

      const matched = places.find(p => {
        if (fid != null && p.properties.fid === fid) {
          if (layerId === 'edificios-3d' && p.kind === 'edificio') return true
          if (layerId === 'servicios-punto' && p.id.startsWith('servicio-pt:')) return true
          if (layerId === 'servicios-poligono' && p.id.startsWith('servicio-poly:')) return true
          if (layerId === 'areas-verdes' && p.kind === 'area_verde') return true
        }
        return false
      })

      const place: CampusPlace = matched ?? {
        id: `map:${layerId}:${fid ?? clickLngLat.join(',')}`,
        kind: layerId === 'edificios-3d' ? 'edificio' : layerId === 'areas-verdes' ? 'area_verde' : 'servicio',
        title: resolveFeatureTitle(props),
        subtitle: '',
        badge: layerId === 'edificios-3d' ? 'EDIF' : layerId === 'areas-verdes' ? 'ÁREA' : 'SERV',
        coordinates: clickLngLat,
        properties: props,
        buildingName: layerId === 'edificios-3d' && props.nombre ? String(props.nombre) : null,
      }
      showPlacePopup(place, clickLngLat)
      selectPlace(place)
    })
  } catch (error) {
    console.error(error)
    sidebar.showLoadError()
  }
})
