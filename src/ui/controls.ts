import type * as maplibregl from 'maplibre-gl'
import { HOME_VIEW } from '../config'
import { applyTheme } from '../map/layers'
import type { MapTheme } from '../types'
import { ICONS } from './icons'

const $ = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!

/** Header actions (home, day/night) and the floating map buttons (3D, recenter, fullscreen, locate). */
export function createMapControls(map: maplibregl.Map, mapCard: HTMLElement, { onLocate }: { onLocate: () => void }) {
  const themeButton = $('#theme-btn')
  const toggle3d = $('#toggle-3d')
  const fullscreen = $('#fullscreen')
  let theme: MapTheme = 'day'

  const flyHome = () => map.flyTo({ ...HOME_VIEW, duration: 1400, essential: true })
  $('#home-btn').addEventListener('click', flyHome)
  $('#recenter').addEventListener('click', flyHome)
  $('#locate-fab').addEventListener('click', onLocate)

  themeButton.addEventListener('click', () => {
    theme = theme === 'day' ? 'night' : 'day'
    applyTheme(map, theme)
    const isNight = theme === 'night'
    themeButton.setAttribute('aria-pressed', String(isNight))
    themeButton.title = isNight ? 'Cambiar a modo día' : 'Cambiar a modo noche'
    themeButton.innerHTML = isNight ? `${ICONS.sun}<span>Día</span>` : `${ICONS.moon}<span>Noche</span>`
  })

  toggle3d.addEventListener('click', () => {
    const to3d = map.getPitch() <= 5
    map.easeTo({ pitch: to3d ? 60 : 0, bearing: to3d ? -20 : 0, duration: 900 })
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
