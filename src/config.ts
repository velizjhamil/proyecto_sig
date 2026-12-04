import type { CampusSite, LngLat } from './types'

export const CAMPUS_SITES: CampusSite[] = [
  {
    id: 'central',
    name: 'Campus Central · Santa Cruz',
    province: 'Andrés Ibáñez (Santa Cruz)',
    center: [-63.1935, -17.7764],
    zoom: 15.8,
    radiusMeters: 2500,
    fallbackOrigin: {
      coordinates: [-63.1915, -17.7782],
      label: 'Campus Central (Vicerrectorado)',
    },
  },
  {
    id: 'fca',
    name: 'FCA · El Vallecito',
    province: 'El Vallecito (Santa Cruz)',
    center: [-63.14837, -17.6992],
    zoom: 16.4,
    radiusMeters: 1500,
    fallbackOrigin: {
      coordinates: [-63.14812, -17.6994],
      label: 'Sede FCA (El Vallecito)',
    },
  },
  {
    id: 'finor',
    name: 'FINOR · Montero',
    province: 'Obispo Santistevan (Montero)',
    center: [-63.2688, -17.3385],
    zoom: 16.4,
    radiusMeters: 1500,
    fallbackOrigin: {
      coordinates: [-63.2682, -17.339],
      label: 'Sede FINOR (Av. Circunvalación)',
    },
  },
  {
    id: 'fich',
    name: 'FICH · Camiri',
    province: 'Cordillera (Camiri)',
    center: [-63.52773, -20.03268],
    zoom: 16.4,
    radiusMeters: 1500,
    fallbackOrigin: {
      coordinates: [-63.5271, -20.0332],
      label: 'Sede FICH (Av. Humberto Suárez Roca)',
    },
  },
  {
    id: 'fini',
    name: 'FINI · Yapacaní',
    province: 'Ichilo (Yapacaní)',
    center: [-63.87857, -17.39672],
    zoom: 16.4,
    radiusMeters: 1500,
    fallbackOrigin: {
      coordinates: [-63.878, -17.3972],
      label: 'Sede FINI (Barrio 12 de Octubre)',
    },
  },
  {
    id: 'faichi',
    name: 'FAICHI · San Ignacio de Velasco',
    province: 'Velasco (San Ignacio de Velasco)',
    center: [-60.96698, -16.38224],
    zoom: 16.4,
    radiusMeters: 1500,
    fallbackOrigin: {
      coordinates: [-60.9665, -16.3829],
      label: 'Sede FAICHI (Calle Junín y Viador Moreno)',
    },
  },
  {
    id: 'fivc',
    name: 'FIVC · Vallegrande',
    province: 'Vallegrande (Vallegrande)',
    center: [-64.10102, -18.48655],
    zoom: 16.4,
    radiusMeters: 1500,
    fallbackOrigin: {
      coordinates: [-64.1003, -18.4872],
      label: 'Sede FIVC (Segundo Anillo / Av. Ejército)',
    },
  },
  {
    id: 'fine',
    name: 'FINE · San Julián',
    province: 'Ñuflo de Chávez (San Julián)',
    center: [-62.61507, -16.90984],
    zoom: 16.4,
    radiusMeters: 1500,
    fallbackOrigin: {
      coordinates: [-62.6156, -16.9106],
      label: 'Sede FINE (Barrio 6 de Agosto)',
    },
  },
]

export const CAMPUS_CENTER: LngLat = CAMPUS_SITES[0].center
export const HOME_VIEW = { center: CAMPUS_CENTER, zoom: CAMPUS_SITES[0].zoom, pitch: 55, bearing: -15 }

/** Maximum straight-line snap distance between an origin/destination and the path network. */
export const MAX_CONNECTOR_METERS = 250

export const NEARBY_SERVICE_TYPES = ['clinic', 'hospital', 'doctors', 'pharmacy', 'dentist', 'library', 'bank', 'atm', 'police']
export const NEARBY_SERVICE_METERS = 80

export const SERVICE_LABELS: Record<string, string> = {
  clinic: 'Clínica / Atención médica',
  hospital: 'Hospital / Centro de salud',
  doctors: 'Consultorio médico',
  pharmacy: 'Farmacia',
  dentist: 'Odontología',
  library: 'Biblioteca',
  restaurant: 'Restaurante',
  fast_food: 'Comida rápida',
  food_court: 'Comedor / Patio de comidas',
  cafe: 'Cafetería',
  ice_cream: 'Heladería',
  internet_cafe: 'Café internet',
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
  university: 'Campus universitario',
  school: 'Unidad educativa',
  community_centre: 'Centro comunitario',
  bus_station: 'Terminal de buses',
  fuel: 'Estación de servicio',
  place_of_worship: 'Iglesia / Templo',
  townhall: 'Alcaldía / Gobierno municipal',
  police: 'Policía',
  telephone: 'Teléfono público',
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
  track: 'Camino rural / senda',
  service: 'Vía interna / de servicio',
  residential: 'Calle vecinal',
  tertiary: 'Vía terciaria',
  tertiary_link: 'Enlace terciario',
  secondary: 'Avenida secundaria',
  secondary_link: 'Enlace secundario',
  primary: 'Avenida principal',
  primary_link: 'Enlace principal',
  trunk: 'Carretera troncal',
  trunk_link: 'Enlace troncal',
}

export const SURFACE_LABELS: Record<string, string> = {
  asphalt: 'Asfalto',
  paving_stones: 'Adoquín / loseta',
  concrete: 'Hormigón',
  'concrete:plates': 'Placas de hormigón',
  cobblestone: 'Empedrado',
  paved: 'Pavimentado',
  unpaved: 'Sin pavimentar',
  ground: 'Suelo natural',
  dirt: 'Tierra',
  earth: 'Tierra',
  compacted: 'Ripio compactado',
  bricks: 'Ladrillo',
}

export const SPORT_LABELS: Record<string, string> = {
  soccer: 'Fútbol',
  basketball: 'Básquetbol',
  tennis: 'Tenis',
  volleyball: 'Vóleibol',
  futsal: 'Fútsal',
  multi: 'Multideportivo',
}
