import * as maplibregl from 'maplibre-gl'
import type { ExpressionSpecification, FilterSpecification, StyleSpecification } from 'maplibre-gl'
import type { Feature, FeatureCollection, LineString, Point } from 'geojson'
import type { CampusCollection, CampusData, LngLat, MapTheme, OfficeFeature, Route, SourceName } from '../types'

export const SOURCE_NAMES: readonly SourceName[] = [
  'areas_verdes',
  'edificios',
  'senderos',
  'acreditaciones',
  'servicios_punto',
  'servicios_poligono',
]

/** Top-to-bottom interactive layers queried on map click. */
export const INTERACTIVE_LAYERS = ['servicios-punto', 'edificios-3d', 'servicios-poligono', 'areas-verdes'] as const

const PEDESTRIAN_HIGHWAYS = ['footway', 'path', 'steps', 'cycleway', 'pedestrian']
const IS_PEDESTRIAN: FilterSpecification = ['in', ['get', 'highway'], ['literal', PEDESTRIAN_HIGHWAYS]]
const IS_FACULTY: ExpressionSpecification = ['any', ['==', ['get', 'categoria'], 'faculty'], ['all', ['has', 'sigla_facultad'], ['!=', ['typeof', ['get', 'sigla_facultad']], 'null'], ['!=', ['get', 'sigla_facultad'], '']]]
const IS_STREET: FilterSpecification = ['!', IS_PEDESTRIAN]

const EMPTY_COLLECTION: FeatureCollection = { type: 'FeatureCollection', features: [] }

const COLORS = {
  route: '#e11d48',
  routeCasing: '#ffffff',
}

/** Last applied theme and selection, so theme switches can repaint the building colors. */
let currentTheme: MapTheme = 'day'
let currentSelection: { fid: number | null, name: string | null } = { fid: null, name: null }

const METERS_PER_FLOOR = 3.3

/** Paint values that change between the clean paper-light day look and dark night mode. */
const THEMES: Record<MapTheme, {
  backgroundColor: string
  imageryOpacity: number
  imageryBrightnessMax: number
  imagerySaturation: number
  imageryContrast: number
  streetColor: string
  pathCasingOpacity: number
  pathColor: string
  pathWidth: number
  nodeOpacity: number
  nodeHaloOpacity: number
  labelColor: string
  labelHalo: string
  selectedBuilding: string
  buildingOutline: string
  buildingOutlineOpacity: number
  routeHalo: string
  routeHaloWidth: number
  routeCasing: string
  glowVisibility: 'visible' | 'none'
  light: maplibregl.LightSpecification
  sky: maplibregl.SkySpecification
}> = {
  day: {
    backgroundColor: '#ffffff',
    imageryOpacity: 0.08,
    imageryBrightnessMax: 1,
    imagerySaturation: -0.85,
    imageryContrast: 0,
    streetColor: '#8dd3f5',
    pathCasingOpacity: 0,
    pathColor: '#52bae9',
    pathWidth: 1.9,
    nodeOpacity: 0.55,
    nodeHaloOpacity: 0,
    labelColor: '#1e293b',
    labelHalo: 'rgba(255, 255, 255, 0.96)',
    selectedBuilding: '#e0432b',
    buildingOutline: '#334155',
    buildingOutlineOpacity: 0.78,
    routeHalo: 'rgba(225, 29, 72, 0.32)',
    routeHaloWidth: 16,
    routeCasing: COLORS.routeCasing,
    glowVisibility: 'none',
    light: { anchor: 'map', position: [1.3, 210, 36], color: '#ffffff', intensity: 0.45 },
    sky: {
      'sky-color': '#dbeafe', 'horizon-color': '#ffffff', 'fog-color': '#ffffff',
      'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.85, 'atmosphere-blend': 0,
    },
  },
  night: {
    backgroundColor: '#0f172a',
    imageryOpacity: 0.42,
    imageryBrightnessMax: 0.32,
    imagerySaturation: -0.6,
    imageryContrast: 0.18,
    streetColor: 'rgba(125, 211, 252, 0.28)',
    pathCasingOpacity: 0,
    pathColor: '#38bdf8',
    pathWidth: 2.2,
    nodeOpacity: 0.85,
    nodeHaloOpacity: 0.5,
    labelColor: '#f1f5f9',
    labelHalo: 'rgba(2, 6, 23, 0.92)',
    selectedBuilding: '#dc2626',
    buildingOutline: '#f59e0b',
    buildingOutlineOpacity: 0.35,
    routeHalo: 'rgba(251, 113, 133, 0.55)',
    routeHaloWidth: 18,
    routeCasing: '#fff1f2',
    glowVisibility: 'visible',
    light: { anchor: 'map', position: [1.5, 200, 55], color: '#a5b4fc', intensity: 0.32 },
    sky: {
      'sky-color': '#020617', 'horizon-color': '#1e293b', 'fog-color': '#0f172a',
      'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.6, 'atmosphere-blend': 0,
    },
  },
}

export const BASE_STYLE: StyleSpecification = {
  version: 8,
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  sources: {
    imagery: {
      type: 'raster', tileSize: 256, maxzoom: 18, attribution: 'Tiles © Esri — World Imagery',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': THEMES.day.backgroundColor } },
    { id: 'imagery', type: 'raster', source: 'imagery', paint: {
      'raster-opacity': THEMES.day.imageryOpacity,
      'raster-brightness-max': THEMES.day.imageryBrightnessMax,
      'raster-saturation': THEMES.day.imagerySaturation,
      'raster-contrast': THEMES.day.imageryContrast,
    } },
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

/** Pedestrian intersection vertices (shared by 3+ segment ends) so high-density geometry stays clean. */
function pathIntersections(paths: CampusCollection): FeatureCollection<Point> {
  const degree = new Map<string, { coordinates: number[], count: number }>()
  for (const feature of paths.features) {
    if (feature.geometry?.type !== 'LineString') continue
    if (!PEDESTRIAN_HIGHWAYS.includes(String(feature.properties?.highway ?? ''))) continue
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
    features: [...degree.values()]
      .filter(({ count }) => count >= 3)
      .map(({ coordinates }) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates }, properties: {},
      })),
  }
}

const hasProp = (prop: string): ExpressionSpecification => [
  'all',
  ['has', prop],
  ['!=', ['typeof', ['get', prop]], 'null'],
  ['!=', ['get', prop], ''],
]

/** Visual hierarchy: selected > faculty > categorized > named campus buildings (warm cream) > unnamed urban filler (muted gray). */
const buildingColor = (selectedFid: number | null, selectedName: string | null, theme: MapTheme = currentTheme): ExpressionSpecification => theme === 'night'
  ? [
      'case',
      selectedFid != null
        ? ['==', ['get', 'fid'], selectedFid]
        : ['==', ['get', 'nombre'], selectedName ?? ''],
      THEMES.night.selectedBuilding,
      ['!', hasProp('nombre')], '#1e293b',
      '#2b3952',
    ]
  : [
  'case',
  selectedFid != null
    ? ['==', ['get', 'fid'], selectedFid]
    : ['==', ['get', 'nombre'], selectedName ?? ''],
  THEMES.day.selectedBuilding,
  ['any', hasProp('facultad'), hasProp('sigla_facultad'), ['==', ['get', 'categoria'], 'faculty']], '#f2c75c',
  ['==', ['get', 'categoria'], 'administration'], '#f6dca0',
  ['==', ['get', 'categoria'], 'laboratory'], '#eae4b2',
  ['!', hasProp('nombre')], [
    'match',
    ['%', ['coalesce', ['to-number', ['get', 'fid'], 0], 0], 4],
    0, '#e5e7ec',
    1, '#dfe2e8',
    2, '#dadde4',
    '#e8eaef',
  ],
  [
    'match',
    ['%', ['coalesce', ['to-number', ['get', 'fid'], 0], 0], 4],
    0, '#f7f1c6',
    1, '#f3ebb6',
    2, '#efe5a9',
    '#f5eebe',
  ],
]

/** Adds every campus source and layer, bottom to top: green areas, service polygons, paths, route, buildings, service points, labels. */
export function addCampusLayers(map: maplibregl.Map, data: CampusData, theme: MapTheme) {
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const
  for (const name of SOURCE_NAMES) map.addSource(name, { type: 'geojson', data: data[name] })
  map.addSource('senderos-nodos', { type: 'geojson', data: pathIntersections(data.senderos) })
  map.addSource('ruta', { type: 'geojson', data: EMPTY_COLLECTION })

  map.addLayer({ id: 'areas-verdes', type: 'fill', source: 'areas_verdes', paint: {
    'fill-color': ['match', ['get', 'tipo'], 'cancha', '#7ec4ab', '#97d3bd'],
    'fill-opacity': 0.88,
  } })
  map.addLayer({ id: 'areas-verdes-borde', type: 'line', source: 'areas_verdes', paint: {
    'line-color': '#355c4f', 'line-width': 0.9, 'line-opacity': 0.75,
  } })

  map.addLayer({ id: 'servicios-poligono', type: 'fill', source: 'servicios_poligono', paint: {
    'fill-color': [
      'match', ['get', 'amenity'],
      ['university', 'school'], '#efe5ab',
      'parking', '#f5cba3',
      '#f8d4b0',
    ],
    'fill-opacity': 0.82,
  } })
  map.addLayer({ id: 'servicios-poligono-borde', type: 'line', source: 'servicios_poligono', paint: {
    'line-color': '#475569',
    'line-width': 0.9,
    'line-opacity': 0.75,
  } })

  map.addLayer({ id: 'senderos-calles', type: 'line', source: 'senderos', filter: IS_STREET, layout: round, paint: {
    'line-width': ['match', ['get', 'highway'], ['primary', 'primary_link'], 2.4, ['secondary', 'secondary_link'], 1.9, 1.3],
  } })
  map.addLayer({ id: 'senderos-casing', type: 'line', source: 'senderos', filter: IS_PEDESTRIAN, layout: round, paint: {
    'line-color': '#ffffff', 'line-width': 3.2,
  } })
  map.addLayer({ id: 'senderos-core', type: 'line', source: 'senderos', filter: IS_PEDESTRIAN, layout: round, paint: {} })
  // Night-only glow stacked over the path core: blurred amber halo, warm mid glow, thin bright filament.
  const glowLayout = { ...round, visibility: 'none' } as const
  map.addLayer({ id: 'senderos-glow-halo', type: 'line', source: 'senderos', filter: IS_PEDESTRIAN, layout: glowLayout, paint: {
    'line-color': '#f59e0b', 'line-opacity': 0.35,
    'line-width': ['interpolate', ['linear'], ['zoom'], 14, 6, 18, 14], 'line-blur': ['interpolate', ['linear'], ['zoom'], 14, 4, 18, 10],
  } })
  map.addLayer({ id: 'senderos-glow-mid', type: 'line', source: 'senderos', filter: IS_PEDESTRIAN, layout: glowLayout, paint: {
    'line-color': '#fbbf24', 'line-opacity': 0.6,
    'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2.5, 18, 5], 'line-blur': 1.5,
  } })
  map.addLayer({ id: 'senderos-glow-core', type: 'line', source: 'senderos', filter: IS_PEDESTRIAN, layout: glowLayout, paint: {
    'line-color': '#fef3c7', 'line-opacity': 0.95,
    'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.8, 18, 1.6],
  } })
  map.addLayer({ id: 'senderos-nodos-halo', type: 'circle', source: 'senderos-nodos', minzoom: 17, paint: {
    'circle-radius': 6, 'circle-color': '#38bdf8', 'circle-blur': 1, 'circle-pitch-alignment': 'map',
  } })
  map.addLayer({ id: 'senderos-nodos', type: 'circle', source: 'senderos-nodos', minzoom: 17, paint: {
    'circle-radius': 2.2, 'circle-color': '#bae6fd', 'circle-stroke-color': '#0284c7', 'circle-stroke-width': 0.8, 'circle-pitch-alignment': 'map',
  } })

  // Route: luminous blurred halo + light casing + crisp rose core stands out in day and night.
  map.addLayer({ id: 'ruta-halo', type: 'line', source: 'ruta', layout: round, paint: {
    'line-blur': 6,
  } })
  map.addLayer({ id: 'ruta-borde', type: 'line', source: 'ruta', layout: round, paint: {
    'line-color': COLORS.routeCasing, 'line-width': ['match', ['get', 'tramo'], 'red', 9.5, 6.5],
  } })
  map.addLayer({ id: 'ruta-linea', type: 'line', source: 'ruta', filter: ['==', ['get', 'tramo'], 'red'], layout: round, paint: {
    'line-color': COLORS.route, 'line-width': 5,
  } })
  map.addLayer({ id: 'ruta-conector', type: 'line', source: 'ruta', filter: ['==', ['get', 'tramo'], 'conector'], layout: { 'line-cap': 'round' }, paint: {
    'line-color': COLORS.route, 'line-width': 3, 'line-dasharray': [1, 1.4],
  } })

  map.addLayer({ id: 'edificios-borde', type: 'line', source: 'edificios', paint: { 'line-width': 1 } })
  map.addLayer({ id: 'edificios-3d', type: 'fill-extrusion', source: 'edificios', paint: {
    'fill-extrusion-color': buildingColor(null, null),
    // Real floor count wherever `pisos` exists (named or not); unnamed filler stays low, named defaults to 1 floor.
    'fill-extrusion-height': [
      'case',
      hasProp('pisos'), ['*', ['max', 1, ['to-number', ['get', 'pisos'], 1]], METERS_PER_FLOOR],
      ['!', hasProp('nombre')], 3,
      METERS_PER_FLOOR,
    ],
    'fill-extrusion-base': 0,
    'fill-extrusion-opacity': 1,
    'fill-extrusion-vertical-gradient': true,
  } })
  map.addLayer({ id: 'servicios-punto', type: 'circle', source: 'servicios_punto', paint: {
    'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 4.2, 18, 6.4],
    'circle-color': [
      'match', ['get', 'tipo'],
      ['clinic', 'hospital', 'doctors', 'pharmacy', 'dentist'], '#f29f8d',
      ['library', 'theatre', 'studio', 'childcare', 'school'], '#9ecae8',
      '#f7cba3',
    ],
    'circle-stroke-color': '#334155',
    'circle-stroke-width': 1.4,
    'circle-pitch-alignment': 'map',
  } })
  const labelLayout = {
    'text-field': [
      'case',
      hasProp('sigla_facultad'),
      ['concat', ['get', 'nombre'], ' (', ['get', 'sigla_facultad'], ')'],
      ['get', 'nombre'],
    ],
    'text-font': ['Noto Sans Regular'],
    'text-size': 11,
    'text-max-width': 9,
    'text-offset': [0, 1.2],
    'text-allow-overlap': false,
    'text-optional': true,
    // Lower key wins placement: faculties, then administration, then the rest.
    'symbol-sort-key': ['case', IS_FACULTY, 0, ['==', ['get', 'categoria'], 'administration'], 1, 2],
  } as maplibregl.SymbolLayerSpecification['layout']
  const labelPaint = { 'text-halo-width': 1.6, 'text-halo-blur': 0.4 }
  map.addLayer({ id: 'edificios-labels', type: 'symbol', source: 'edificios', minzoom: 15.6,
    filter: ['all', hasProp('nombre'), IS_FACULTY], layout: labelLayout, paint: labelPaint })
  map.addLayer({ id: 'edificios-labels-modulos', type: 'symbol', source: 'edificios', minzoom: 16.2,
    filter: ['all', hasProp('nombre'), ['!', IS_FACULTY]], layout: labelLayout, paint: labelPaint })

  applyTheme(map, theme)
}

/** Switches background paper/dark tone, faint imagery opacity, path look and label contrast. */
export function applyTheme(map: maplibregl.Map, theme: MapTheme) {
  const values = THEMES[theme]
  currentTheme = theme
  type PaintArgs = Parameters<maplibregl.Map['setPaintProperty']>
  const paint = (layer: string, property: PaintArgs[1], value: PaintArgs[2]) => {
    if (map.getLayer(layer)) map.setPaintProperty(layer, property, value)
  }
  paint('background', 'background-color', values.backgroundColor)
  paint('imagery', 'raster-opacity', values.imageryOpacity)
  paint('imagery', 'raster-brightness-max', values.imageryBrightnessMax)
  paint('imagery', 'raster-saturation', values.imagerySaturation)
  paint('imagery', 'raster-contrast', values.imageryContrast)
  map.setLight(values.light)
  map.setSky(values.sky)
  paint('senderos-calles', 'line-color', values.streetColor)
  paint('senderos-casing', 'line-opacity', values.pathCasingOpacity)
  paint('senderos-core', 'line-color', values.pathColor)
  paint('senderos-core', 'line-width', values.pathWidth)
  for (const layer of ['senderos-glow-halo', 'senderos-glow-mid', 'senderos-glow-core']) {
    if (map.getLayer(layer)) map.setLayoutProperty(layer, 'visibility', values.glowVisibility)
  }
  paint('senderos-nodos', 'circle-opacity', values.nodeOpacity)
  paint('senderos-nodos-halo', 'circle-opacity', values.nodeHaloOpacity)
  for (const layer of ['edificios-labels', 'edificios-labels-modulos']) {
    paint(layer, 'text-color', values.labelColor)
    paint(layer, 'text-halo-color', values.labelHalo)
  }
  paint('edificios-borde', 'line-color', values.buildingOutline)
  paint('edificios-borde', 'line-opacity', values.buildingOutlineOpacity)
  paint('ruta-halo', 'line-color', values.routeHalo)
  paint('ruta-halo', 'line-width', values.routeHaloWidth)
  paint('ruta-borde', 'line-color', values.routeCasing)
  paint('edificios-3d', 'fill-extrusion-color', buildingColor(currentSelection.fid, currentSelection.name, theme))
}

/** Paints only the given building (preferring `fid`, falling back to `nombre`) in the highlight color; nulls clear it. */
export function highlightBuilding(map: maplibregl.Map, buildingFid: number | null, buildingName: string | null = null) {
  currentSelection = { fid: buildingFid, name: buildingName }
  if (map.getLayer('edificios-3d')) {
    map.setPaintProperty('edificios-3d', 'fill-extrusion-color', buildingColor(buildingFid, buildingName))
  }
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

/** Short badge (sigla, or initials of the name) so marker pills never truncate with an ellipsis. */
function officeBadge(sigla: string, fullName: string): string {
  if (sigla && sigla.length <= 8) return sigla.toUpperCase()
  const source = sigla || fullName
  const initials = source
    .split(/[\s\-/]+/)
    .filter(word => word.length > 2 || /^[A-Z0-9]+$/.test(word))
    .map(word => word[0].toUpperCase())
    .join('')
  return (initials || source.slice(0, 4).toUpperCase()).slice(0, 6)
}

/** Adds one HTML marker per office, staggering nearby markers horizontally so overlapping pills stay visible. */
export function addOfficeMarkers(map: maplibregl.Map, offices: OfficeFeature[], onSelect: (office: OfficeFeature) => void) {
  const elements = new Map<string, HTMLElement>()
  const sorted = [...offices].sort((a, b) => a.geometry.coordinates[0] - b.geometry.coordinates[0])

  sorted.forEach((office, index) => {
    const key = String(office.properties.fid ?? office.properties.sigla ?? index)
    const fullName = String(office.properties.nombre ?? 'Oficina de acreditación').trim()
    const rawSigla = office.properties.sigla != null ? String(office.properties.sigla).trim() : ''
    const label = officeBadge(rawSigla, fullName)
    const [lng, lat] = office.geometry.coordinates as LngLat
    const closeNeighbors = sorted.filter(other => {
      const [olng, olat] = other.geometry.coordinates
      return Math.hypot(lng - olng, lat - olat) < 0.00035
    })
    const neighborIndex = closeNeighbors.indexOf(office)
    const offsetX = closeNeighbors.length > 1 ? (neighborIndex - (closeNeighbors.length - 1) / 2) * 58 : 0

    const element = document.createElement('button')
    element.type = 'button'
    element.className = 'office-marker'
    element.title = fullName
    element.setAttribute('aria-label', fullName)
    const pill = document.createElement('span')
    pill.className = 'office-marker-pill'
    pill.textContent = label
    const dot = document.createElement('span')
    dot.className = 'office-marker-dot'
    element.append(pill, dot)
    element.addEventListener('click', event => {
      event.stopPropagation()
      onSelect(office)
    })
    elements.set(key, element)
    new maplibregl.Marker({ element, anchor: 'bottom', offset: [offsetX, 0] })
      .setLngLat([lng, lat])
      .addTo(map)
  })
  return (activeKey: string | null) =>
    elements.forEach((element, key) => element.classList.toggle('is-active', key === activeKey))
}
