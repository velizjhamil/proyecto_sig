import type { LngLat } from './types'

export const CAMPUS_CENTER: LngLat = [-63.1935, -17.7764]
export const HOME_VIEW = { center: CAMPUS_CENTER, zoom: 15.8, pitch: 55, bearing: -15 }

/** GPS fixes farther than this cannot be routed over the campus path network. */
export const MAX_METERS_FROM_CAMPUS = 2500

/** Fallback origin inside the campus for testing when the user is outside the campus radius or denies GPS. */
export const CAMPUS_FALLBACK_ORIGIN: { coordinates: LngLat; label: string } = {
  coordinates: [-63.1915, -17.7782],
  label: 'Campus UAGRM (Vicerrectorado)',
}

export const NEARBY_SERVICE_TYPES = ['clinic', 'doctors', 'pharmacy', 'dentist', 'library', 'bank', 'atm']
export const NEARBY_SERVICE_METERS = 80

export const SERVICE_LABELS: Record<string, string> = {
  clinic: 'Clínica / Atención médica',
  doctors: 'Consultorio médico',
  pharmacy: 'Farmacia',
  dentist: 'Odontología',
  library: 'Biblioteca',
  restaurant: 'Restaurante',
  fast_food: 'Comida rápida',
  food_court: 'Comedor / Patio de comidas',
  cafe: 'Cafetería',
  bank: 'Banco',
  atm: 'Cajero automático',
  theatre: 'Auditorio / Teatro',
  childcare: 'Guardería',
  post_office: 'Correo / Mensajería',
  studio: 'Estudio / Canal TV',
  veterinary: 'Veterinaria',
  motorcycle_parking: 'Parqueo de motos',
  parking: 'Parqueo',
  toilets: 'Baños',
  shelter: 'Cobertura / Tinglado',
  university: 'Edificio universitario',
  school: 'Unidad educativa',
  community_centre: 'Centro comunitario',
}

export const CATEGORY_LABELS: Record<string, string> = {
  faculty: 'Facultad',
  administration: 'Administración',
  laboratory: 'Laboratorio',
  area_verde: 'Área verde',
  cancha: 'Cancha deportiva',
}

export const HIGHWAY_LABELS: Record<string, string> = {
  footway: 'Sendero peatonal',
  path: 'Camino peatonal',
  steps: 'Escalinata',
  cycleway: 'Ciclovía',
  service: 'Vía interna / de servicio',
  residential: 'Calle vecinal',
  tertiary: 'Vía terciaria',
  tertiary_link: 'Enlace terciario',
  secondary: 'Avenida secundaria',
  secondary_link: 'Enlace secundario',
  primary: 'Avenida principal',
  primary_link: 'Enlace principal',
}

export const SURFACE_LABELS: Record<string, string> = {
  asphalt: 'Asfalto',
  paving_stones: 'Adoquín / loseta',
  concrete: 'Hormigón',
  'concrete:plates': 'Placas de hormigón',
  cobblestone: 'Empedrado',
  paved: 'Pavimentado',
  earth: 'Tierra',
  bricks: 'Ladrillo',
}

export const SPORT_LABELS: Record<string, string> = {
  soccer: 'Fútbol',
  basketball: 'Básquetbol',
  tennis: 'Tenis',
}
