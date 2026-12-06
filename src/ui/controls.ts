import type * as maplibregl from 'maplibre-gl'
import { applyTheme } from '../map/layers'
import type { MapTheme } from '../types'
import { ICONS } from './icons'

const $ = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!

type ThemeMode = 'auto' | 'day' | 'night'
const MODE_KEY = 'mapa-uagrm:theme-mode'
const MODE_ORDER: ThemeMode[] = ['auto', 'day', 'night']
const AUTO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2v14a7 7 0 0 1 0-14Z"/></svg>'
// Santa Cruz de la Sierra, Bolivia (UTC-4, no DST): day from 06:00 to 18:29, night otherwise.
const DAY_START_MIN = 6 * 60
const NIGHT_START_MIN = 18 * 60 + 30

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function themeForSantaCruz(now = new Date()): MapTheme {
  const parts = timeFormat.formatToParts(now)
  const hour = Number(parts.find(p => p.type === 'hour')?.value ?? 12) % 24
  const minute = Number(parts.find(p => p.type === 'minute')?.value ?? 0)
  const minutes = hour * 60 + minute
  return minutes >= DAY_START_MIN && minutes < NIGHT_START_MIN ? 'day' : 'night'
}

function readStoredMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(MODE_KEY)
    return stored === 'day' || stored === 'night' || stored === 'auto' ? stored : 'auto'
  } catch {
    return 'auto'
  }
}

/** Header theme toggle and floating map buttons (3D, recenter, fullscreen, GPS locate). */
export function createMapControls(
  map: maplibregl.Map,
  mapCard: HTMLElement,
  { onLocate, onRecenter }: { onLocate: () => void; onRecenter: () => void },
) {
  const themeButton = $('#theme-btn')
  const toggle3d = $('#toggle-3d')
  const fullscreen = $('#fullscreen')
  let mode: ThemeMode = readStoredMode()
  let theme: MapTheme = mode === 'auto' ? themeForSantaCruz() : mode
  // Layers do not exist until the map loads; main.ts reads getTheme() when adding them.
  let layersReady = false
  map.once('load', () => {
    layersReady = true
    applyTheme(map, theme)
  })

  $('#recenter').addEventListener('click', onRecenter)
  $('#locate-fab').addEventListener('click', onLocate)

  const renderTheme = () => {
    // Lets DOM overlays (assistant) switch palette through CSS variables.
    document.documentElement.dataset.theme = theme
    const themeName = theme === 'night' ? 'Noche' : 'Día'
    const next = MODE_ORDER[(MODE_ORDER.indexOf(mode) + 1) % MODE_ORDER.length]
    const nextName = { auto: 'automático', day: 'día', night: 'noche' }[next]
    const label = mode === 'auto' ? `Auto · ${themeName}` : themeName
    const icon = mode === 'auto' ? AUTO_ICON : theme === 'night' ? ICONS.moon : ICONS.sun
    themeButton.setAttribute('aria-pressed', String(mode !== 'auto'))
    themeButton.title = `Tema: ${label}. Cambiar a modo ${nextName}`
    themeButton.setAttribute('aria-label', `Tema del mapa: ${label}. Cambiar a modo ${nextName}`)
    themeButton.innerHTML = `${icon}<span>${label}</span>`
  }

  const setTheme = (next: MapTheme) => {
    if (next === theme) return
    theme = next
    if (layersReady) applyTheme(map, theme)
    renderTheme()
  }

  themeButton.addEventListener('click', () => {
    mode = MODE_ORDER[(MODE_ORDER.indexOf(mode) + 1) % MODE_ORDER.length]
    try { localStorage.setItem(MODE_KEY, mode) } catch { /* storage unavailable: keep in memory */ }
    const resolved: MapTheme = mode === 'auto' ? themeForSantaCruz() : mode
    if (resolved === theme) renderTheme()
    else setTheme(resolved)
  })
  // Re-evaluate while in Auto so the map flips at 06:00 / 18:30 without a reload.
  const refreshAuto = () => { if (mode === 'auto') setTheme(themeForSantaCruz()) }
  window.setInterval(refreshAuto, 60_000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAuto() })
  renderTheme()

  toggle3d.addEventListener('click', () => {
    const to3d = map.getPitch() <= 5
    map.easeTo({ pitch: to3d ? 55 : 0, bearing: to3d ? -15 : 0, duration: 900 })
  })
  map.on('pitchend', () => {
    const is3d = map.getPitch() > 5
    toggle3d.classList.toggle('is-active', is3d)
    toggle3d.setAttribute('aria-pressed', String(is3d))
    toggle3d.title = is3d ? 'Cambiar a vista 2D' : 'Cambiar a vista 3D'
    toggle3d.querySelector('span')!.textContent = is3d ? '3D' : '2D'
  })

  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await mapCard.requestFullscreen()
    } catch (error) {
      console.error(error)
    }
  })
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement)
    fullscreen.classList.toggle('is-active', active)
    fullscreen.setAttribute('aria-pressed', String(active))
    fullscreen.title = active ? 'Salir de pantalla completa' : 'Pantalla completa'
  })

  return { getTheme: () => theme }
}
