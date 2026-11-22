import * as maplibregl from 'maplibre-gl'
import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl'
import type { Feature, FeatureCollection, LineString, Point } from 'geojson'
import type { CampusCollection, CampusData, LngLat, MapTheme, OfficeFeature, Route, SourceName } from '../types'

export const SOURCE_NAMES: readonly SourceName[] = ['areas_verdes', 'edificios', 'senderos', 'acreditaciones', 'servicios']
/** Layers whose features open a popup on click. */
export const INTERACTIVE_LAYERS = ['servicios', 'edificios-3d', 'areas-verdes'] as const

const EMPTY_COLLECTION: FeatureCollection = { type: 'FeatureCollection', features: [] }

const COLORS = {
  building: '#e2e8f0',
  accreditationBuilding: '#dbeafe',
  selectedBuilding: '#dc2626',
  route: '#e11d48',
  routeCasing: '#ffffff',
}

/** Paint values that change between the day and night satellite looks. */
const THEMES: Record<MapTheme, {
  imageryBrightness: number
  pathColor: string
  pathWidth: number
  pathGlowOpacity: number
  nodeOpacity: number
  nodeHaloOpacity: number
  labelColor: string
  labelHalo: string
}> = {
  day: {
    imageryBrightness: 1,
    pathColor: 'rgba(250, 244, 228, 0.7)',
    pathWidth: 2,
    pathGlowOpacity: 0,
    nodeOpacity: 0.5,
    nodeHaloOpacity: 0,
    labelColor: '#1e293b',
    labelHalo: 'rgba(255, 255, 255, 0.9)',
  },
  night: {
    imageryBrightness: 0.45,
    pathColor: '#ffd43b',
    pathWidth: 2.5,
    pathGlowOpacity: 0.55,
    nodeOpacity: 1,
    nodeHaloOpacity: 0.7,
    labelColor: '#e2e8f0',
    labelHalo: '#05070d',
  },
}

export const BASE_STYLE: StyleSpecification = {
  version: 8,
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  sources: {
    imagery: {
      type: 'raster', tileSize: 256, attribution: 'Tiles © Esri — World Imagery',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#dfe6ee' } },
    { id: 'imagery', type: 'raster', source: 'imagery', paint: { 'raster-brightness-max': THEMES.day.imageryBrightness } },
  ],
}

export async function loadCampusData(baseUrl: string): Promise<CampusData> {
  const entries = await Promise.all(SOURCE_NAMES.map(async name => {
    const response = await fetch(`${baseUrl}data/${name}.geojson`)
    if (!response.ok) throw new Error(`Unable to load ${name}: ${response.status}`)
    return [name, await response.json() as CampusCollection] as const
  }))
  return Object.fromEntries(entries) as CampusData
}

/** Path vertices: every vertex is a node; intersections (shared by 3+ segment ends) are drawn bigger. */
function pathNodes(paths: CampusCollection): FeatureCollection<Point> {
  const degree = new Map<string, { coordinates: number[], count: number }>()
  for (const feature of paths.features) {
    if (feature.geometry?.type !== 'LineString') continue
    const coordinates = (feature.geometry as LineString).coordinates
    coordinates.forEach((position, index) => {
      const key = position.join(',')
      const isEnd = index === 0 || index === coordinates.length - 1
      const node = degree.get(key) ?? { coordinates: position, count: 0 }
      node.count += isEnd ? 1 : 2
      degree.set(key, node)
    })
  }
  return {
    type: 'FeatureCollection',
    features: [...degree.values()].map(({ coordinates, count }) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { interseccion: count >= 3 },
    })),
  }
}

const buildingColor = (selectedBuilding: string | null): ExpressionSpecification => [
  'case',
  ['==', ['get', 'nombre'], selectedBuilding ?? ''], COLORS.selectedBuilding,
  ['==', ['get', 'categoria'], 'acreditacion'], COLORS.accreditationBuilding,
  COLORS.building,
]

/** Adds every campus source and layer, bottom to top: green areas, paths, route, buildings, services, labels. */
export function addCampusLayers(map: maplibregl.Map, data: CampusData, theme: MapTheme) {
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const
  map.setLight({ anchor: 'map', position: [1.4, 210, 35], color: '#ffffff', intensity: 0.4 })
  for (const name of SOURCE_NAMES) map.addSource(name, { type: 'geojson', data: data[name] })
  map.addSource('senderos-nodos', { type: 'geojson', data: pathNodes(data.senderos) })
  map.addSource('ruta', { type: 'geojson', data: EMPTY_COLLECTION })

  map.addLayer({ id: 'areas-verdes', type: 'fill', source: 'areas_verdes', paint: {
    'fill-color': ['match', ['get', 'tipo'], 'cancha', '#1f5f3a', '#1b4d33'],
    'fill-opacity': 0.55,
    'fill-outline-color': '#40c057',
  } })
  map.addLayer({ id: 'areas-verdes-borde', type: 'line', source: 'areas_verdes', paint: {
    'line-color': '#51cf66', 'line-width': 1, 'line-opacity': 0.45, 'line-dasharray': [2, 2],
  } })

  map.addLayer({ id: 'senderos-glow', type: 'line', source: 'senderos', layout: round, paint: {
    'line-color': '#ffb703', 'line-width': 10, 'line-blur': 8,
  } })
  map.addLayer({ id: 'senderos-core', type: 'line', source: 'senderos', layout: round, paint: {} })
  map.addLayer({ id: 'senderos-nodos-halo', type: 'circle', source: 'senderos-nodos', paint: {
    'circle-radius': ['case', ['get', 'interseccion'], 9, 6],
    'circle-color': '#ffb703', 'circle-blur': 1, 'circle-pitch-alignment': 'map',
  } })
  map.addLayer({ id: 'senderos-nodos', type: 'circle', source: 'senderos-nodos', paint: {
    'circle-radius': ['case', ['get', 'interseccion'], 3, 2],
    'circle-color': '#fff3c4', 'circle-pitch-alignment': 'map',
  } })

  // Route: soft shadow + white casing + rose core keeps it legible on bright and dimmed imagery.
  map.addLayer({ id: 'ruta-sombra', type: 'line', source: 'ruta', layout: round, paint: {
    'line-color': 'rgba(15, 23, 42, 0.35)', 'line-width': 14, 'line-blur': 5,
  } })
  map.addLayer({ id: 'ruta-borde', type: 'line', source: 'ruta', layout: round, paint: {
    'line-color': COLORS.routeCasing, 'line-width': ['match', ['get', 'tramo'], 'red', 10, 7],
  } })
  map.addLayer({ id: 'ruta-linea', type: 'line', source: 'ruta', filter: ['==', ['get', 'tramo'], 'red'], layout: round, paint: {
    'line-color': COLORS.route, 'line-width': 5.5,
  } })
  map.addLayer({ id: 'ruta-conector', type: 'line', source: 'ruta', filter: ['==', ['get', 'tramo'], 'conector'], layout: { 'line-cap': 'round' }, paint: {
    'line-color': COLORS.route, 'line-width': 3, 'line-dasharray': [1, 1.4],
  } })

  map.addLayer({ id: 'edificios-3d', type: 'fill-extrusion', source: 'edificios', paint: {
    'fill-extrusion-color': buildingColor(null),
    'fill-extrusion-height': ['*', ['to-number', ['get', 'pisos'], 1], 4.5],
    'fill-extrusion-base': 0,
    'fill-extrusion-opacity': 0.92,
    'fill-extrusion-vertical-gradient': true,
  } })
  map.addLayer({ id: 'servicios', type: 'circle', source: 'servicios', paint: {
    'circle-radius': 6,
    'circle-color': ['match', ['get', 'tipo'], ['centro_medico', 'extintor'], '#e03131', '#0b1020'],
    'circle-stroke-color': '#ffffff',
    'circle-stroke-width': 3,
    'circle-pitch-alignment': 'map',
  } })
  map.addLayer({ id: 'edificios-labels', type: 'symbol', source: 'edificios', minzoom: 16.8, layout: {
    'text-field': ['get', 'nombre'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1.4],
  }, paint: { 'text-halo-width': 1.4 } })

  applyTheme(map, theme)
}

/** Switches imagery brightness, path look and label contrast. Safe before the campus layers exist. */
export function applyTheme(map: maplibregl.Map, theme: MapTheme) {
  const values = THEMES[theme]
  type PaintArgs = Parameters<maplibregl.Map['setPaintProperty']>
  const paint = (layer: string, property: PaintArgs[1], value: PaintArgs[2]) => {
    if (map.getLayer(layer)) map.setPaintProperty(layer, property, value)
  }
  paint('imagery', 'raster-brightness-max', values.imageryBrightness)
  paint('senderos-core', 'line-color', values.pathColor)
  paint('senderos-core', 'line-width', values.pathWidth)
  paint('senderos-glow', 'line-opacity', values.pathGlowOpacity)
  paint('senderos-nodos', 'circle-opacity', values.nodeOpacity)
  paint('senderos-nodos-halo', 'circle-opacity', values.nodeHaloOpacity)
  paint('edificios-labels', 'text-color', values.labelColor)
  paint('edificios-labels', 'text-halo-color', values.labelHalo)
}

/** Paints only the given building (by `edificios.nombre`) in the highlight color; null clears it. */
export function highlightBuilding(map: maplibregl.Map, buildingName: string | null) {
  if (map.getLayer('edificios-3d')) map.setPaintProperty('edificios-3d', 'fill-extrusion-color', buildingColor(buildingName))
}

function routeFeatures(route: Route): FeatureCollection<LineString> {
  const line = (coordinates: LngLat[], tramo: string): Feature<LineString> =>
    ({ type: 'Feature', properties: { tramo }, geometry: { type: 'LineString', coordinates } })
  const network = route.network.length > 1 ? route.network : [route.network[0], route.network[0]]
  return {
    type: 'FeatureCollection',
    features: [line(network, 'red'), line(route.startConnector, 'conector'), line(route.endConnector, 'conector')],
  }
}

/** Draws the route, or clears it with null. */
export function setRouteData(map: maplibregl.Map, route: Route | null) {
  const source = map.getSource('ruta') as maplibregl.GeoJSONSource | undefined
  source?.setData(route ? routeFeatures(route) : EMPTY_COLLECTION)
}

/** Adds one HTML marker per office and returns a function that highlights the active one. */
export function addOfficeMarkers(map: maplibregl.Map, offices: OfficeFeature[], onSelect: (office: OfficeFeature) => void) {
  const elements = new Map<string, HTMLElement>()
  for (const office of offices) {
    const sigla = String(office.properties.sigla ?? '')
    const element = document.createElement('button')
    element.type = 'button'
    element.className = 'office-marker'
    element.setAttribute('aria-label', String(office.properties.nombre ?? 'Oficina de acreditación'))
    const pill = document.createElement('span')
    pill.className = 'office-marker-pill'
    pill.textContent = sigla
    const dot = document.createElement('span')
    dot.className = 'office-marker-dot'
    element.append(pill, dot)
    element.addEventListener('click', event => {
      event.stopPropagation()
      onSelect(office)
    })
    elements.set(sigla, element)
    new maplibregl.Marker({ element, anchor: 'bottom' }).setLngLat(office.geometry.coordinates as LngLat).addTo(map)
  }
  return (activeSigla: string | null) =>
    elements.forEach((element, sigla) => element.classList.toggle('is-active', sigla === activeSigla))
}
