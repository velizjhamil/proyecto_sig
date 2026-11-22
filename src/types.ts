import type { Feature, FeatureCollection, Geometry, LineString, Point } from 'geojson'

/* GeoJSON */
export type LngLat = [number, number]
export type Properties = Record<string, unknown>
export type CampusCollection = FeatureCollection<Geometry, Properties>
export type SourceName = 'areas_verdes' | 'edificios' | 'senderos' | 'acreditaciones' | 'servicios'
export type CampusData = Record<SourceName, CampusCollection>

/* Offices and services */
export interface OfficeProperties extends Properties {
  nombre?: string
  sigla?: string
  facultad?: string
  /** Name of the building that hosts the office; matches `edificios.nombre`. */
  edificio?: string
  piso?: number | string
  horario?: string
  telefono?: string
}
export type OfficeFeature = Feature<Point, OfficeProperties>

export interface ServiceProperties extends Properties {
  nombre?: string
  /** e.g. `entrada`, `extintor`, `centro_medico`. */
  tipo?: string
}
export type ServiceFeature = Feature<Geometry, ServiceProperties>
export type EntranceFeature = Feature<Point, ServiceProperties>

/* Routing */
export interface GraphNode {
  id: string
  coordinates: LngLat
}

/** Undirected weighted graph: shared path vertices are nodes, segment lengths in meters are weights. */
export interface RoutingGraph {
  nodes: Map<string, GraphNode>
  edges: Map<string, Map<string, number>>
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

export type OriginKind = 'gps' | 'mapa' | 'entrada'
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
