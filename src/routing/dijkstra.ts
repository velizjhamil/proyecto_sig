import { distance, length, lineString, point, pointToLineDistance } from '@turf/turf'
import type { Feature, FeatureCollection, Geometry, Point, Position } from 'geojson'
import { MAX_CONNECTOR_METERS } from '../config'
import type { GraphNode, LngLat, NearbyService, Route, RoutingGraph } from '../types'

/** Average walking speed: 4.5 km/h. */
export const WALKING_METERS_PER_MINUTE = 75

/** Cost multipliers so Dijkstra prefers pedestrian paths over vehicular avenues while keeping crossings usable. */
const HIGHWAY_PENALTIES: Record<string, number> = {
  footway: 1,
  path: 1,
  steps: 1.05,
  pedestrian: 1,
  cycleway: 1.15,
  track: 1.3,
  service: 1.5,
  residential: 1.6,
  tertiary: 2.2,
  tertiary_link: 2.2,
  secondary: 3,
  secondary_link: 3,
  primary: 4.5,
  primary_link: 4.5,
  trunk: 5,
  trunk_link: 5,
}

const MIN_COMPONENT_NODES = 100

const keyOf = ([lng, lat]: Position) => `${lng.toFixed(7)},${lat.toFixed(7)}`
const samePosition = (a: Position, b: Position) => keyOf(a) === keyOf(b)

/** Keeps every significant connected component (one per campus/province) while pruning tiny isolated stubs. */
function keepCampusComponents(nodes: Map<string, GraphNode>, edges: Map<string, Map<string, number>>): RoutingGraph {
  const visited = new Set<string>()
  const filteredNodes = new Map<string, GraphNode>()
  const filteredEdges = new Map<string, Map<string, number>>()
  const components = new Map<string, number>()
  let componentIndex = 0

  for (const startId of nodes.keys()) {
    if (visited.has(startId)) continue
    const component: string[] = []
    const queue = [startId]
    visited.add(startId)
    while (queue.length) {
      const id = queue.pop()!
      component.push(id)
      for (const neighbor of edges.get(id)?.keys() ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor)
          queue.push(neighbor)
        }
      }
    }
    if (component.length < MIN_COMPONENT_NODES) continue
    componentIndex += 1
    for (const id of component) {
      filteredNodes.set(id, nodes.get(id)!)
      filteredEdges.set(id, edges.get(id)!)
      components.set(id, componentIndex)
    }
  }
  return { nodes: filteredNodes, edges: filteredEdges, components }
}

export function buildGraph(paths: FeatureCollection<Geometry>): RoutingGraph {
  const nodes = new Map<string, GraphNode>()
  const edges = new Map<string, Map<string, number>>()

  const addNode = (position: Position) => {
    const id = keyOf(position)
    if (!nodes.has(id)) {
      nodes.set(id, { id, coordinates: [position[0], position[1]] })
      edges.set(id, new Map())
    }
    return id
  }

  for (const feature of paths.features) {
    const geometry = feature.geometry
    const highway = String(feature.properties?.highway ?? '')
    const penalty = HIGHWAY_PENALTIES[highway] ?? 1.5
    const lines = geometry?.type === 'LineString' ? [geometry.coordinates]
      : geometry?.type === 'MultiLineString' ? geometry.coordinates
        : []
    for (const line of lines) {
      for (let index = 1; index < line.length; index++) {
        const from = addNode(line[index - 1])
        const to = addNode(line[index])
        if (from === to) continue
        const weight = distance(point(line[index - 1]), point(line[index]), { units: 'meters' }) * penalty
        const current = edges.get(from)!.get(to)
        if (current === undefined || weight < current) {
          edges.get(from)!.set(to, weight)
          edges.get(to)!.set(from, weight)
        }
      }
    }
  }
  return keepCampusComponents(nodes, edges)
}

export function nearestNode(graph: RoutingGraph, coordinates: LngLat) {
  let best: { node: GraphNode, distanceMeters: number } | null = null
  const target = point(coordinates)
  for (const node of graph.nodes.values()) {
    const meters = distance(target, point(node.coordinates), { units: 'meters' })
    if (!best || meters < best.distanceMeters) best = { node, distanceMeters: meters }
  }
  return best
}

class MinHeap {
  private items: { id: string, cost: number }[] = []

  get size() { return this.items.length }

  push(id: string, cost: number) {
    const items = this.items
    items.push({ id, cost })
    let index = items.length - 1
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (items[parent].cost <= items[index].cost) break
      ;[items[parent], items[index]] = [items[index], items[parent]]
      index = parent
    }
  }

  pop() {
    const items = this.items
    const top = items[0]
    const last = items.pop()!
    if (items.length) {
      items[0] = last
      let index = 0
      for (;;) {
        const left = index * 2 + 1
        const right = left + 1
        let smallest = index
        if (left < items.length && items[left].cost < items[smallest].cost) smallest = left
        if (right < items.length && items[right].cost < items[smallest].cost) smallest = right
        if (smallest === index) break
        ;[items[smallest], items[index]] = [items[index], items[smallest]]
        index = smallest
      }
    }
    return top
  }
}

/** Dijkstra shortest path. Returns the node ids from start to end, or null when unreachable. */
export function dijkstra(graph: RoutingGraph, startId: string, endId: string): string[] | null {
  if (!graph.nodes.has(startId) || !graph.nodes.has(endId)) return null
  const costs = new Map<string, number>([[startId, 0]])
  const previous = new Map<string, string>()
  const visited = new Set<string>()
  const queue = new MinHeap()
  queue.push(startId, 0)

  while (queue.size) {
    const { id, cost } = queue.pop()
    if (visited.has(id)) continue
    visited.add(id)
    if (id === endId) break
    for (const [neighbor, weight] of graph.edges.get(id) ?? []) {
      const candidate = cost + weight
      if (candidate < (costs.get(neighbor) ?? Infinity)) {
        costs.set(neighbor, candidate)
        previous.set(neighbor, id)
        queue.push(neighbor, candidate)
      }
    }
  }

  if (!visited.has(endId)) return null
  const path = [endId]
  while (path[0] !== startId) path.unshift(previous.get(path[0])!)
  return path
}

export function computeRoute(graph: RoutingGraph, origin: LngLat, destination: LngLat): Route | null {
  const start = nearestNode(graph, origin)
  const end = nearestNode(graph, destination)
  if (!start || !end) return null
  if (start.distanceMeters > MAX_CONNECTOR_METERS || end.distanceMeters > MAX_CONNECTOR_METERS) return null
  if (graph.components.get(start.node.id) !== graph.components.get(end.node.id)) return null
  const ids = dijkstra(graph, start.node.id, end.node.id)
  if (!ids) return null

  const network = ids.map(id => graph.nodes.get(id)!.coordinates)
  const full: LngLat[] = []
  for (const position of [origin, ...network, destination]) {
    if (!full.length || !samePosition(full[full.length - 1], position)) full.push(position)
  }
  if (full.length === 1) full.push(full[0])
  const line = lineString(full)

  return {
    network,
    startConnector: [origin, network[0]],
    endConnector: [network[network.length - 1], destination],
    full: line,
    distanceMeters: length(line, { units: 'kilometers' }) * 1000,
  }
}

/** Point features of the given types within `maxMeters` of the route, closest first. */
export function servicesNearRoute<P extends Record<string, unknown>>(
  route: Route,
  services: Feature<Geometry, P>[],
  types: string[],
  maxMeters = 60,
): NearbyService<P>[] {
  return services
    .filter((feature): feature is Feature<Point, P> =>
      feature.geometry?.type === 'Point' && types.includes(String(feature.properties?.tipo)))
    .map(feature => ({ feature, distanceMeters: pointToLineDistance(feature, route.full, { units: 'meters' }) }))
    .filter(({ distanceMeters }) => distanceMeters <= maxMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
}

export const walkingMinutes = (meters: number) => Math.max(1, Math.round(meters / WALKING_METERS_PER_MINUTE))
