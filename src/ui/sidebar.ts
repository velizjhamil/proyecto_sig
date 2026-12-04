import { NEARBY_SERVICE_METERS, SERVICE_LABELS } from '../config'
import { walkingMinutes } from '../routing/dijkstra'
import type {
  CampusPlace, CampusSite, NearbyService, NoticeAction, NoticeTone, Origin, Route, ServiceProperties,
} from '../types'
import { ICONS } from './icons'

export interface SidebarHandlers {
  onSelectSite: (site: CampusSite) => void
  onSelectPlace: (place: CampusPlace) => void
  onRoutePlace: (place: CampusPlace) => void
  onLocate: () => void
  onTogglePick: () => void
  onClearRoute: () => void
}

type PrimaryFilter = 'oficina' | 'edificio' | 'otros' | 'all'
type OtherSubfilter = 'all' | 'servicio' | 'area_verde'

const FILTER_TITLES: Record<PrimaryFilter, string> = {
  oficina: 'Oficinas de acreditación',
  edificio: 'Edificios y facultades',
  otros: 'Servicios y áreas verdes',
  all: 'Todos los lugares',
}

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const normalize = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function serviceGroup(tipo: string): string {
  if (['clinic', 'hospital', 'doctors', 'pharmacy', 'dentist'].includes(tipo)) return 'health'
  if (['library', 'theatre', 'studio', 'childcare', 'school'].includes(tipo)) return 'academic'
  return 'general'
}

/** Side panel: campus/province selector, search, office-first filters, place list and route summary. */
export function createSidebar(handlers: SidebarHandlers) {
  const panel = $('#panel')
  const toggle = $<HTMLButtonElement>('#panel-toggle')
  const siteSelect = $<HTMLSelectElement>('#site-select')
  const input = $<HTMLInputElement>('#search-input')
  const list = $<HTMLUListElement>('#office-list')
  const listTitle = $('#list-title')
  const countBadge = $('#office-count')
  const pickButton = $<HTMLButtonElement>('#pick-origin')
  const routeStatus = $('#route-status')
  const originStatus = $('#origin-status')
  const destinationStatus = $('#destination-status')
  const notice = $<HTMLParagraphElement>('#route-notice')
  const routeCard = $('#route-card')
  const otherFilters = $('#other-filters')
  const filterTabs = document.querySelectorAll<HTMLButtonElement>('.filter-tab')
  const subfilterTabs = document.querySelectorAll<HTMLButtonElement>('.subfilter-tab')

  let sites: CampusSite[] = []
  let activeSiteId = 'central'
  let places: CampusPlace[] = []
  let activeId: string | null = null
  let activeFilter: PrimaryFilter = 'oficina'
  let activeSubfilter: OtherSubfilter = 'all'

  siteSelect.addEventListener('change', () => {
    const selected = sites.find(site => site.id === siteSelect.value)
    if (!selected) return
    activeSiteId = selected.id
    renderList()
    handlers.onSelectSite(selected)
  })

  function setSites(nextSites: CampusSite[]) {
    sites = nextSites
    siteSelect.replaceChildren(...nextSites.map(site => {
      const option = document.createElement('option')
      option.value = site.id
      option.textContent = site.name
      return option
    }))
    if (nextSites.length) activeSiteId = nextSites[0].id
  }

  function setActiveSite(siteId: string) {
    activeSiteId = siteId
    siteSelect.value = siteId
    renderList()
  }

  /* Panel visibility */
  const isOpen = () => !panel.classList.contains('is-hidden')
  function setOpen(open: boolean) {
    if (open === isOpen()) return
    panel.classList.toggle('is-hidden', !open)
    panel.inert = !open
    toggle.classList.toggle('is-collapsed', !open)
    toggle.setAttribute('aria-expanded', String(open))
    toggle.textContent = open ? '< Ocultar panel' : 'Mostrar panel >'
  }
  toggle.addEventListener('click', () => setOpen(!isOpen()))

  /* Filter tabs */
  function setFilter(next: PrimaryFilter) {
    activeFilter = next
    filterTabs.forEach(btn => {
      const selected = btn.dataset.filter === next
      btn.classList.toggle('is-active', selected)
      btn.setAttribute('aria-selected', String(selected))
    })
    otherFilters.hidden = next !== 'otros'
    listTitle.textContent = FILTER_TITLES[next]
    renderList()
  }

  filterTabs.forEach(tab => {
    tab.addEventListener('click', () => setFilter((tab.dataset.filter as PrimaryFilter) ?? 'oficina'))
  })

  subfilterTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      activeSubfilter = (tab.dataset.subfilter as OtherSubfilter) ?? 'all'
      subfilterTabs.forEach(btn => {
        const selected = btn === tab
        btn.classList.toggle('is-active', selected)
        btn.setAttribute('aria-pressed', String(selected))
      })
      renderList()
    })
  })

  function matchesCategory(place: CampusPlace): boolean {
    if (activeFilter === 'all') return true
    if (activeFilter === 'otros') {
      if (activeSubfilter !== 'all') return place.kind === activeSubfilter
      return place.kind === 'servicio' || place.kind === 'area_verde'
    }
    return place.kind === activeFilter
  }

  /* Search + place list */
  function renderList() {
    const query = normalize(input.value.trim())
    const matchesQuery = (place: CampusPlace) =>
      !query || [place.title, place.subtitle, place.badge].some(value => normalize(value).includes(query))

    const sitePlaces = places.filter(place => place.siteId === activeSiteId)
    const matches = sitePlaces.filter(place => matchesCategory(place) && matchesQuery(place))
    const unit = activeFilter === 'oficina'
      ? (matches.length === 1 ? 'oficina' : 'oficinas')
      : (matches.length === 1 ? 'lugar' : 'lugares')
    countBadge.textContent = `${matches.length} ${unit}`

    if (!matches.length) {
      const empty = element('li', 'empty', 'Sin resultados en esta categoría')
      if (query && activeFilter !== 'all' && sitePlaces.some(matchesQuery)) {
        const showAll = element('button', 'empty-action', 'Buscar en toda la sede')
        showAll.type = 'button'
        showAll.addEventListener('click', () => setFilter('all'))
        empty.append(showAll)
      }
      list.replaceChildren(empty)
      return
    }

    list.replaceChildren(...matches.map(place => {
      const row = document.createElement('li')
      row.className = 'place-row'

      const button = element('button', 'office-item')
      button.type = 'button'
      button.dataset.placeId = place.id
      button.classList.toggle('is-active', place.id === activeId)
      button.setAttribute('aria-label', place.title)

      const text = element('span', 'office-text')
      text.append(
        element('strong', '', place.title),
        element('small', '', place.subtitle),
      )
      const badgeClass = place.isFaculty ? 'is-faculty' : `is-${place.kind}`
      const badge = element('span', `office-sigla ${badgeClass}`, place.badge)
      button.append(badge, text)
      button.addEventListener('click', () => handlers.onSelectPlace(place))

      const routeButton = element('button', 'quick-route-btn')
      routeButton.type = 'button'
      routeButton.title = `Cómo llegar a ${place.title}`
      routeButton.setAttribute('aria-label', `Cómo llegar a ${place.title}`)
      routeButton.innerHTML = ICONS.directions
      routeButton.addEventListener('click', event => {
        event.stopPropagation()
        handlers.onRoutePlace(place)
      })

      row.append(button, routeButton)
      return row
    }))
  }
  input.addEventListener('input', renderList)
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape' && input.value) {
      input.value = ''
      renderList()
    }
  })

  function setActive(placeId: string | null) {
    activeId = placeId
    list.querySelectorAll<HTMLButtonElement>('.office-item').forEach(button => {
      const active = button.dataset.placeId === placeId
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-current', String(active))
    })
  }

  /* Route controls */
  $('#use-gps').addEventListener('click', handlers.onLocate)
  pickButton.addEventListener('click', handlers.onTogglePick)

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

  function setRouteStatus(origin: Origin | null, destination: CampusPlace | null) {
    originStatus.textContent = origin?.label ?? 'Sin definir'
    destinationStatus.textContent = destination
      ? destination.title
      : 'Elige un lugar o pulsa ruta'
  }

  /* Route summary card */
  function showRouteSummary(route: Route, nearby: NearbyService<ServiceProperties>[], origin: Origin, destination: CampusPlace) {
    const header = element('header', 'route-card-header')
    const titles = element('div', 'route-card-titles')
    titles.append(element('p', 'eyebrow', 'Ruta activa'), element('h2', 'route-card-title', destination.title))
    const badgeClass = destination.isFaculty ? 'is-faculty' : `is-${destination.kind}`
    header.append(element('span', `popup-sigla ${badgeClass}`, destination.badge), titles)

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
      const tipo = String(feature.properties?.tipo ?? '')
      const typeLabel = SERVICE_LABELS[tipo] ?? tipo.replaceAll('_', ' ')
      const item = element('li', 'route-service')
      item.append(
        element('i', `service-dot is-${serviceGroup(tipo)}`),
        element('span', '', String(feature.properties?.nombre ?? typeLabel)),
        element('small', '', `${typeLabel} · a ${Math.round(distanceMeters)} m`),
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
    routeStatus.hidden = true
  }

  function hideRouteSummary() {
    routeCard.hidden = true
    routeCard.replaceChildren()
    routeStatus.hidden = false
  }

  return {
    isOpen,
    setOpen,
    setSites,
    setActiveSite,
    setPlaces(next: CampusPlace[]) { places = next; renderList() },
    setActive,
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
