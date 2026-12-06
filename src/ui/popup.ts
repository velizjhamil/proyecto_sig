import { CATEGORY_LABELS, HIGHWAY_LABELS, SERVICE_LABELS, SPORT_LABELS, SURFACE_LABELS } from '../config'
import type { Properties } from '../types'
import { ICONS } from './icons'

const LABELS: Record<string, string> = {
  nombre: 'Nombre',
  name: 'Nombre',
  sigla: 'Sigla',
  sigla_facultad: 'Sigla',
  facultad: 'Facultad',
  edificio: 'Edificio',
  piso: 'Piso',
  pisos: 'Pisos del edificio',
  horario: 'Horario',
  telefono: 'Teléfono',
  provincia: 'Provincia',
  categoria: 'Categoría',
  superficie_m2: 'Superficie (m²)',
  tipo: 'Tipo',
  amenity: 'Servicio',
  sport: 'Deporte',
  highway: 'Vía',
  surface: 'Superficie',
  longitud_m: 'Longitud (m)',
}

const SKIP_KEYS = new Set(['fid', 'altura', 'nombre', 'name', 'sigla', 'sigla_facultad'])

function translateCategoryOrType(value: string): string {
  return SERVICE_LABELS[value] ?? CATEGORY_LABELS[value] ?? value.replaceAll('_', ' ')
}

function formatValue(key: string, value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Sí' : 'No'
  if (key === 'superficie_m2' && typeof value === 'number') return value.toLocaleString('es-BO')
  if (key === 'longitud_m' && typeof value === 'number') return `${value.toLocaleString('es-BO')} m`
  const text = String(value).trim()
  if (key === 'piso') return /^\d+$/.test(text) ? `Piso ${text}` : text
  if (key === 'pisos') return /^\d+$/.test(text) ? `${text} ${text === '1' ? 'piso' : 'pisos'}` : text
  if (key === 'tipo' || key === 'amenity') return SERVICE_LABELS[text] ?? text.replaceAll('_', ' ')
  if (key === 'categoria') return CATEGORY_LABELS[text] ?? text.replaceAll('_', ' ')
  if (key === 'highway') return HIGHWAY_LABELS[text] ?? text.replaceAll('_', ' ')
  if (key === 'surface') return SURFACE_LABELS[text] ?? text.replaceAll('_', ' ')
  if (key === 'sport') {
    return text.split(';').map(part => SPORT_LABELS[part.trim()] ?? part.trim()).join(', ')
  }
  return text.replaceAll('_', ' ')
}

export function resolveFeatureTitle(properties: Properties, fallback = 'Lugar del campus'): string {
  const rawName = properties.nombre ?? properties.name
  if (rawName != null && String(rawName).trim() !== '') return String(rawName).trim()
  const category = properties.tipo ?? properties.amenity ?? properties.categoria
  if (category != null && String(category).trim() !== '') return translateCategoryOrType(String(category).trim())
  return fallback
}

/**
 * Builds the popup card for any campus feature and adds the "Cómo llegar" button when `onRoute` is provided.
 */
export function createPopupContent(
  properties: Properties,
  onRoute?: () => void,
  fallbackTitle?: string,
  buildingTotalFloors?: string | number | null,
): HTMLElement {
  const card = document.createElement('article')
  card.className = 'popup-card'
  const sigla = properties.sigla ?? properties.sigla_facultad
  const badgeText = sigla != null && String(sigla).trim() !== ''
    ? String(sigla).trim()
    : properties.tipo
      ? translateCategoryOrType(String(properties.tipo).trim())
      : properties.amenity
        ? translateCategoryOrType(String(properties.amenity).trim())
        : properties.categoria
          ? translateCategoryOrType(String(properties.categoria).trim())
          : null
  if (badgeText) {
    const badge = document.createElement('span')
    badge.className = 'popup-sigla'
    badge.textContent = badgeText
    card.append(badge)
  }
  const title = document.createElement('h2')
  title.textContent = resolveFeatureTitle(properties, fallbackTitle)

  const details = document.createElement('dl')
  const isOffice = properties.piso != null && properties.piso !== ''
  const addRow = (label: string, text: string, className?: string) => {
    const term = document.createElement('dt')
    term.textContent = label
    const description = document.createElement('dd')
    description.textContent = text
    if (className) term.className = description.className = className
    details.append(term, description)
  }
  for (const [key, value] of Object.entries(properties)) {
    if (SKIP_KEYS.has(key)) continue
    if (value == null || value === '' || value === 'null') continue
    if (key === 'piso') {
      // Office floor: where the office serves, not the building height.
      addRow('Atiende en', formatValue(key, value), 'is-floor')
      const total = buildingTotalFloors != null ? String(buildingTotalFloors).trim() : ''
      if (total) addRow('Total del edificio', formatValue('pisos', total), 'is-floor-total')
      continue
    }
    if (key === 'pisos' && isOffice && buildingTotalFloors != null && String(buildingTotalFloors).trim()) continue
    addRow(LABELS[key] ?? key.replaceAll('_', ' '), formatValue(key, value))
  }
  card.append(title)
  if (details.childElementCount > 0) card.append(details)

  if (onRoute) {
    const routeButton = document.createElement('button')
    routeButton.type = 'button'
    routeButton.className = 'route-btn'
    routeButton.innerHTML = `${ICONS.directions}<span>Cómo llegar</span>`
    routeButton.addEventListener('click', onRoute)
    card.append(routeButton)
  }
  return card
}
