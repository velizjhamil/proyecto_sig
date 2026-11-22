import type { LngLat } from './types'

export const CAMPUS_CENTER: LngLat = [-63.19, -17.777]
export const HOME_VIEW = { center: CAMPUS_CENTER, zoom: 16.2, pitch: 60, bearing: -20 }

/** GPS fixes farther than this cannot be routed over the campus path network. */
export const MAX_METERS_FROM_CAMPUS = 2000

export const NEARBY_SERVICE_TYPES = ['extintor', 'centro_medico']
export const NEARBY_SERVICE_METERS = 60
export const SERVICE_LABELS: Record<string, string> = { extintor: 'Extintor', centro_medico: 'Centro médico' }
