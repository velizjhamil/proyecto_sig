import type { Properties } from '../types'
import { ICONS } from './icons'

const LABELS: Record<string, string> = {
  nombre: 'Nombre', sigla: 'Sigla', facultad: 'Facultad', edificio: 'Edificio', piso: 'Piso',
  horario: 'Horario', telefono: 'Teléfono', categoria: 'Categoría', pisos: 'Pisos',
  superficie_m2: 'Superficie (m²)', tipo: 'Tipo', dato_de_prueba: 'Dato de prueba',
}

function formatValue(key: string, value: unknown) {
  if (value == null || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Sí' : 'No'
  if (key === 'superficie_m2' && typeof value === 'number') return value.toLocaleString('es-BO')
  return String(value).replaceAll('_', ' ')
}

/**
 * Builds the popup card for any campus feature. Pass `onRoute` (offices only)
 * to add the "Cómo llegar" button.
 */
export function createPopupContent(properties: Properties, onRoute?: () => void): HTMLElement {
  const card = document.createElement('article')
  card.className = 'popup-card'
  if (properties.sigla) {
    const badge = document.createElement('span')
    badge.className = 'popup-sigla'
    badge.textContent = String(properties.sigla)
    card.append(badge)
  }
  const title = document.createElement('h2')
  title.textContent = String(properties.nombre ?? 'Sin nombre')
  const details = document.createElement('dl')
  for (const [key, value] of Object.entries(properties)) {
    if (key === 'nombre' || key === 'sigla') continue
    const term = document.createElement('dt')
    term.textContent = LABELS[key] ?? key.replaceAll('_', ' ')
    const description = document.createElement('dd')
    description.textContent = formatValue(key, value)
    details.append(term, description)
  }
  card.append(title, details)
  if (onRoute) {
    const routeButton = document.createElement('button')
    routeButton.type = 'button'
    routeButton.className = 'route-btn'
    routeButton.innerHTML = `${ICONS.locate}<span>Cómo llegar</span>`
    routeButton.addEventListener('click', onRoute)
    card.append(routeButton)
  }
  return card
}
