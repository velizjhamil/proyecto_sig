import './style.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import * as maplibregl from 'maplibre-gl'
// MapLibre 6 loads its worker from a separate file that Vite does not bundle on its own.
// Without it, GeoJSON sources are never parsed and no vector layer renders.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { HOME_VIEW } from './config'
import { BASE_STYLE, INTERACTIVE_LAYERS, addCampusLayers, addOfficeMarkers, highlightBuilding, loadCampusData } from './map/layers'
import { createRoutePlanner } from './routePlanner'
import { buildGraph } from './routing/dijkstra'
import type { LngLat, OfficeFeature, Properties } from './types'
import { createMapControls } from './ui/controls'
import { createPopupContent } from './ui/popup'
import { isMobile, renderShell } from './ui/shell'
import { createSidebar } from './ui/sidebar'

maplibregl.setWorkerUrl(workerUrl)

const { mapCard } = renderShell(document.querySelector<HTMLDivElement>('#app')!)

const map = new maplibregl.Map({ container: 'map', style: BASE_STYLE, ...HOME_VIEW, maxPitch: 75 })
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
// The map card resizes while the side panel animates; keep the canvas in sync on every frame.
new ResizeObserver(() => map.resize()).observe(mapCard)

const popup = new maplibregl.Popup({ className: 'light-popup', maxWidth: '320px', offset: 14 })
let offices: OfficeFeature[] = []
let setActiveMarker: (sigla: string | null) => void = () => {}

/** Highlights one office everywhere: list row, map marker and its 3D building. */
function selectOffice(sigla: string | null) {
  const office = offices.find(({ properties }) => String(properties.sigla ?? '') === sigla)
  sidebar.setActive(sigla)
  setActiveMarker(sigla)
  highlightBuilding(map, office?.properties.edificio ?? null)
}

function showPopup(properties: Properties, coordinates: LngLat, offset = 14, office?: OfficeFeature) {
  const content = createPopupContent(properties, office && (() => planner.routeTo(office)))
  popup.setOffset(offset).setLngLat(coordinates).setDOMContent(content).addTo(map)
}

function openOffice(office: OfficeFeature) {
  const coordinates = office.geometry.coordinates as LngLat
  map.flyTo({ center: coordinates, zoom: 18, pitch: 60, bearing: map.getBearing(), essential: true })
  showPopup(office.properties, coordinates, 46, office)
  selectOffice(String(office.properties.sigla ?? ''))
  if (isMobile()) sidebar.setOpen(false)
}

const sidebar = createSidebar({
  onSelectOffice: openOffice,
  onLocate: () => planner.locateUser(),
  onTogglePick: () => planner.togglePicking(),
  onEntrance: (coordinates, label) => planner.setEntranceOrigin(coordinates, label),
  onClearRoute: () => planner.clearRoute(),
  onPanelResize: () => map.resize(),
})
const planner = createRoutePlanner(map, sidebar, { closePopup: () => popup.remove(), selectOffice })
const controls = createMapControls(map, mapCard, { onLocate: () => planner.locateUser() })
popup.on('close', () => selectOffice(null))
if (isMobile()) sidebar.setOpen(false)

map.on('load', async () => {
  try {
    const data = await loadCampusData(import.meta.env.BASE_URL)
    addCampusLayers(map, data, controls.getTheme())

    for (const layer of INTERACTIVE_LAYERS) {
      map.on('click', layer, event => {
        if (planner.isPicking()) return
        const feature = event.features?.[0]
        if (feature) showPopup(feature.properties ?? {}, [event.lngLat.lng, event.lngLat.lat])
      })
      map.on('mouseenter', layer, () => { if (!planner.isPicking()) map.getCanvas().style.cursor = 'pointer' })
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = planner.isPicking() ? 'crosshair' : '' })
    }

    planner.setNetwork(buildGraph(data.senderos), data.servicios.features)
    offices = data.acreditaciones.features
      .filter((feature): feature is OfficeFeature => feature.geometry?.type === 'Point')
    setActiveMarker = addOfficeMarkers(map, offices, openOffice)
    sidebar.setOffices(offices)
  } catch (error) {
    console.error(error)
    sidebar.showLoadError()
  }
})
