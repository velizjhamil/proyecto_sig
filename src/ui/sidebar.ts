import { NEARBY_SERVICE_METERS, SERVICE_LABELS } from '../config'
import { walkingMinutes } from '../routing/dijkstra'
import type {
  EntranceFeature, LngLat, NearbyService, NoticeAction, NoticeTone, OfficeFeature, Origin, Route, ServiceProperties,
} from '../types'
import { ICONS } from './icons'

export interface SidebarHandlers {
  onSelectOffice: (office: OfficeFeature) => void
  onLocate: () => void
  onTogglePick: () => void
  onEntrance: (coordinates: LngLat, label: string) => void
  onClearRoute: () => void
  /** The panel changed width: the map must resize. */
  onPanelResize: () => void
}

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const normalize = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** Side panel: search, office list, walking-route controls and route summary. */
export function createSidebar(handlers: SidebarHandlers) {
  const panel = $('#panel')
  const toggle = $<HTMLButtonElement>('#panel-toggle')
  const input = $<HTMLInputElement>('#search-input')
  const list = $<HTMLUListElement>('#office-list')
  const countBadge = $('#office-count')
  const pickButton = $<HTMLButtonElement>('#pick-origin')
  const entranceSelect = $<HTMLSelectElement>('#entrance-select')
  const originStatus = $('#origin-status')
  const destinationStatus = $('#destination-status')
  const notice = $<HTMLParagraphElement>('#route-notice')
  const routeCard = $('#route-card')

  let offices: OfficeFeature[] = []
  let activeSigla: string | null = null

  /* Panel visibility */
  const isOpen = () => !panel.classList.contains('is-hidden')
  function setOpen(open: boolean) {
    if (open === isOpen()) return
    panel.classList.toggle('is-hidden', !open)
    panel.inert = !open
    toggle.classList.toggle('is-collapsed', !open)
    toggle.setAttribute('aria-expanded', String(open))
    toggle.textContent = open ? '< Ocultar panel' : 'Mostrar panel >'
    handlers.onPanelResize()
  }
  toggle.addEventListener('click', () => setOpen(!isOpen()))
  panel.addEventListener('transitionend', event => { if (event.target === panel) handlers.onPanelResize() })

  /* Search + office list */
  function renderList() {
    const query = normalize(input.value.trim())
    const matches = offices.filter(({ properties }) =>
      [properties.nombre, properties.facultad, properties.sigla].some(value => normalize(value).includes(query)))
    countBadge.textContent = `${matches.length} ${matches.length === 1 ? 'oficina' : 'oficinas'}`
    if (!matches.length) {
      list.replaceChildren(element('li', 'empty', 'Sin resultados'))
      return
    }
    list.replaceChildren(...matches.map(office => {
      const sigla = String(office.properties.sigla ?? '')
      const button = element('button', 'office-item')
      button.type = 'button'
      button.dataset.sigla = sigla
      button.classList.toggle('is-active', sigla === activeSigla)
      button.setAttribute('aria-label', String(office.properties.nombre ?? sigla))
      const text = element('span', 'office-text')
      text.append(
        element('strong', '', String(office.properties.facultad ?? office.properties.nombre ?? '')),
        element('small', '', `Piso ${office.properties.piso ?? '—'} · ${office.properties.edificio ?? ''}`),
      )
      const arrow = element('span', 'office-arrow')
      arrow.innerHTML = ICONS.chevron
      button.append(element('span', 'office-sigla', sigla), text, arrow)
      button.addEventListener('click', () => handlers.onSelectOffice(office))
      const item = document.createElement('li')
      item.append(button)
      return item
    }))
  }
  input.addEventListener('input', renderList)

  function setActive(sigla: string | null) {
    activeSigla = sigla
    list.querySelectorAll<HTMLButtonElement>('.office-item').forEach(button => {
      const active = button.dataset.sigla === sigla
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-current', String(active))
    })
  }

  /* Route controls */
  $('#use-gps').addEventListener('click', handlers.onLocate)
  pickButton.addEventListener('click', handlers.onTogglePick)
  entranceSelect.addEventListener('change', () => {
    if (!entranceSelect.value) return
    const [lng, lat] = entranceSelect.value.split(',').map(Number)
    handlers.onEntrance([lng, lat], entranceSelect.selectedOptions[0].textContent ?? 'Entrada del campus')
  })

  function setEntrances(entrances: EntranceFeature[]) {
    entranceSelect.append(...entrances.map(entrance => {
      const option = document.createElement('option')
      option.value = (entrance.geometry.coordinates as LngLat).join(',')
      option.textContent = String(entrance.properties.nombre ?? 'Entrada')
      return option
    }))
  }

  /** Starts from the first campus entrance; returns false while entrances are not loaded yet. */
  function selectFirstEntrance() {
    const entrance = entranceSelect.options[1]
    if (!entrance) return false
    entranceSelect.value = entrance.value
    entranceSelect.dispatchEvent(new Event('change'))
    return true
  }

  /** Both "Mi ubicación" buttons (panel and map) share the loading state. */
  function setLocating(active: boolean) {
    document.querySelectorAll<HTMLButtonElement>('[data-action="locate"]').forEach(button => {
      button.disabled = active
      button.classList.toggle('is-loading', active)
    })
  }

  function setPicking(active: boolean) {
    pickButton.classList.toggle('is-active', active)
    pickButton.setAttribute('aria-pressed', String(active))
  }

  function showNotice(message: string | null, tone: NoticeTone = 'info', action?: NoticeAction) {
    notice.hidden = !message
    notice.textContent = message ?? ''
    notice.dataset.tone = tone
    if (message && action) {
      const button = element('button', 'notice-action', action.label)
      button.type = 'button'
      button.addEventListener('click', action.onClick)
      notice.append(button)
    }
    if (message && tone === 'warning') setOpen(true)
  }

  function setRouteStatus(origin: Origin | null, destination: OfficeFeature | null) {
    originStatus.textContent = origin?.label ?? 'Sin definir'
    destinationStatus.textContent = destination
      ? `${destination.properties.sigla} · ${destination.properties.edificio}`
      : 'Usa “Cómo llegar” en una oficina'
  }

  /* Route summary card */
  function showRouteSummary(route: Route, nearby: NearbyService<ServiceProperties>[], origin: Origin, destination: OfficeFeature) {
    const header = element('header', 'route-card-header')
    const titles = element('div', 'route-card-titles')
    titles.append(element('p', 'eyebrow', 'Ruta peatonal'), element('h2', 'route-card-title', String(destination.properties.nombre ?? 'Destino')))
    header.append(element('span', 'popup-sigla', String(destination.properties.sigla ?? '')), titles)

    const stats = element('div', 'route-stats')
    const stat = (value: string, label: string) => {
      const box = element('div', 'route-stat')
      box.append(element('strong', '', value), element('small', '', label))
      return box
    }
    stats.append(
      stat(`${Math.round(route.distanceMeters).toLocaleString('es-BO')} m`, 'Distancia total'),
      stat(`≈ ${walkingMinutes(route.distanceMeters)} min`, 'Caminando'),
    )

    const servicesList = element('ul', 'route-services')
    if (!nearby.length) {
      servicesList.append(element('li', 'route-service is-empty', `Ninguno a menos de ${NEARBY_SERVICE_METERS} m del recorrido.`))
    }
    for (const { feature, distanceMeters } of nearby) {
      const tipo = String(feature.properties.tipo)
      const item = element('li', 'route-service')
      item.append(
        element('i', `service-dot is-${tipo}`),
        element('span', '', String(feature.properties.nombre ?? SERVICE_LABELS[tipo] ?? tipo)),
        element('small', '', `${SERVICE_LABELS[tipo] ?? tipo} · a ${Math.round(distanceMeters)} m`),
      )
      servicesList.append(item)
    }

    const clear = element('button', 'clear-route-btn', 'Limpiar ruta')
    clear.type = 'button'
    clear.addEventListener('click', handlers.onClearRoute)
    routeCard.replaceChildren(
      header, stats,
      element('p', 'route-from', `Desde: ${origin.label}`),
      element('h3', 'route-subtitle', `Servicios cercanos (≤ ${NEARBY_SERVICE_METERS} m)`),
      servicesList, clear,
    )
    routeCard.hidden = false
  }

  function hideRouteSummary() {
    routeCard.hidden = true
    routeCard.replaceChildren()
  }

  return {
    isOpen,
    setOpen,
    setOffices(next: OfficeFeature[]) { offices = next; renderList() },
    setActive,
    setEntrances,
    selectFirstEntrance,
    clearEntrance() { entranceSelect.value = '' },
    setLocating,
    setPicking,
    showNotice,
    noticeText: () => notice.textContent ?? '',
    setRouteStatus,
    showRouteSummary,
    hideRouteSummary,
    showLoadError() { list.replaceChildren(element('li', 'empty', 'No se pudieron cargar los datos del mapa.')) },
  }
}

export type Sidebar = ReturnType<typeof createSidebar>
