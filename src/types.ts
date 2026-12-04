import type { Feature, FeatureCollection, Geometry, LineString, Point } from 'geojson'

/* GeoJSON */
export type LngLat = [number, number]
export type Properties = Record<string, unknown>
export type CampusCollection = FeatureCollection<Geometry, Properties>
export type SourceName =
  | 'areas_verdes'
  | 'edificios'
  | 'senderos'
  | 'acreditaciones'
  | 'servicios_punto'
  | 'servicios_poligono'
export type CampusData = Record<SourceName, CampusCollection>

/* Places, offices and services */
export type PlaceKind = 'oficina' | 'edificio' | 'servicio' | 'area_verde'

export interface OfficeProperties extends Properties {
  fid?: number
  nombre?: string
  sigla?: string
  facultad?: string
  /** Name of the building that hosts the office; matches `edificios.nombre`. */
  edificio?: string | null
  piso?: number | string
  horario?: string
  telefono?: string | null
}
export type OfficeFeature = Feature<Point, OfficeProperties>

export interface ServiceProperties extends Properties {
  fid?: number
  nombre?: string | null
  name?: string | null
  /** OSM-style type in `servicios_punto` (e.g. `clinic`, `library`, `cafe`). */
  tipo?: string
  /** OSM-style amenity in `servicios_poligono` (e.g. `parking`, `toilets`). */
  amenity?: string
}
export type ServiceFeature = Feature<Geometry, ServiceProperties>

/** Campus or regional branch (`sede`). */
export interface CampusSite {
  id: string
  name: string
  province: string
  center: LngLat
  zoom: number
  /** Walking-route radius around this campus center in meters. */
  radiusMeters: number
  fallbackOrigin: { coordinates: LngLat; label: string }
}

/** Unified searchable & routable destination across offices, buildings, services and green areas. */
export interface CampusPlace {
  id: string
  kind: PlaceKind
  siteId: string
  title: string
  subtitle: string
  badge: string
  coordinates: LngLat
  properties: Properties
  /** Matching `edificios.fid` / `edificios.nombre` to highlight in 3D when selected. */
  buildingFid?: number | null
  buildingName: string | null
  isFaculty?: boolean
  officeSigla?: string
}

/* Routing */
export interface GraphNode {
  id: string
  coordinates: LngLat
}

/** Undirected weighted graph: shared path vertices are nodes, weighted edge costs + connected component ids. */
export interface RoutingGraph {
  nodes: Map<string, GraphNode>
  edges: Map<string, Map<string, number>>
  components: Map<string, number>
}

export interface Route {
  /** Node-to-node path over the network (may hold a single node when origin and destination share it). */
  network: LngLat[]
  /** Straight connector from the origin to the first network node. */
  startConnector: LngLat[]
  /** Straight connector from the last network node to the destination. */
  endConnector: LngLat[]
  /** Full walk: origin → network → destination, without consecutive duplicates. */
  full: Feature<LineString>
  distanceMeters: number
}

export interface NearbyService<P = Properties> {
  feature: Feature<Point, P>
  distanceMeters: number
}

export type OriginKind = 'gps' | 'mapa' | 'campus'
export interface Origin {
  coordinates: LngLat
  label: string
  kind: OriginKind
}

/* UI */
export type MapTheme = 'day' | 'night'
export type NoticeTone = 'info' | 'warning'
export interface NoticeAction {
  label: string
  onClick: () => void
}
