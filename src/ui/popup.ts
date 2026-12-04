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
  pisos: 'Pisos',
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
export function createPopupContent(properties: Properties, onRoute?: () => void, fallbackTitle?: string): HTMLElement {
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
  for (const [key, value] of Object.entries(properties)) {
    if (SKIP_KEYS.has(key)) continue
    if (value == null || value === '' || value === 'null') continue
    const term = document.createElement('dt')
    term.textContent = LABELS[key] ?? key.replaceAll('_', ' ')
    const description = document.createElement('dd')
    description.textContent = formatValue(key, value)
    details.append(term, description)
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
