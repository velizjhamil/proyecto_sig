import { ICONS } from './icons'

export const isMobile = () => window.matchMedia('(max-width: 640px)').matches

/** Renders the static page skeleton: institutional header, side panel card and map card. */
export function renderShell(root: HTMLElement) {
  root.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <span class="brand-badge">${ICONS.campus}</span>
        <div class="brand-text">
          <h1>OFICINAS DE ACREDITACIÓN - U.A.G.R.M.</h1>
          <p>Mapa interactivo del campus</p>
        </div>
      </div>
      <div class="topbar-actions">
        <button id="home-btn" class="topbar-btn" type="button" title="Centrar en el campus">${ICONS.home}<span>Inicio</span></button>
        <button id="theme-btn" class="topbar-btn" type="button" aria-pressed="false" title="Cambiar a modo noche">${ICONS.moon}<span>Noche</span></button>
      </div>
    </header>
    <div class="layout">
      <aside id="panel" class="panel card" aria-label="Oficinas de Acreditación">
        <div class="search-box">
          ${ICONS.search}
          <label class="sr-only" for="search-input">Buscar por nombre o facultad</label>
          <input id="search-input" class="search-input" type="search" placeholder="Buscar oficina o facultad" autocomplete="off" />
        </div>
        <section class="route-planner" aria-labelledby="route-title">
          <h2 id="route-title" class="section-title">Ruta peatonal</h2>
          <div class="route-actions">
            <button id="use-gps" class="action-btn" type="button" data-action="locate">${ICONS.locate}<span>Mi ubicación</span></button>
            <button id="pick-origin" class="action-btn" type="button" aria-pressed="false">${ICONS.pin}<span>Elegir en mapa</span></button>
          </div>
          <label class="sr-only" for="entrance-select">Empezar desde una entrada del campus</label>
          <select id="entrance-select" class="select-input"><option value="">O empieza desde una entrada…</option></select>
          <dl class="route-status">
            <dt>Inicio</dt><dd id="origin-status">Sin definir</dd>
            <dt>Destino</dt><dd id="destination-status">Usa “Cómo llegar” en una oficina</dd>
          </dl>
          <p id="route-notice" class="route-notice" role="status" hidden></p>
          <section id="route-card" class="route-card" aria-live="polite" aria-label="Resumen de la ruta" hidden></section>
        </section>
        <div class="list-header">
          <h2 class="section-title">Oficinas de acreditación</h2>
          <span id="office-count" class="count-badge">0 oficinas</span>
        </div>
        <ul id="office-list" class="office-list" aria-live="polite"></ul>
        <small class="note">Ubicaciones y datos de prueba</small>
      </aside>
      <section id="map-card" class="map-card card">
        <main id="map" aria-label="Mapa de Oficinas de Acreditación UAGRM"></main>
        <button id="panel-toggle" class="panel-toggle" type="button" aria-controls="panel" aria-expanded="true">&lt; Ocultar panel</button>
        <nav class="quick-actions" aria-label="Acciones rápidas">
          <button id="toggle-3d" class="fab is-active" type="button" title="Cambiar a vista 2D" aria-pressed="true">${ICONS.cube}<span>3D</span></button>
          <button id="recenter" class="fab" type="button" title="Centrar en el campus">${ICONS.target}</button>
          <button id="fullscreen" class="fab" type="button" title="Pantalla completa" aria-pressed="false">${ICONS.expand}</button>
          <button id="locate-fab" class="fab" type="button" title="Mi ubicación" data-action="locate">${ICONS.locate}</button>
        </nav>
        <footer class="legend" aria-label="Leyenda">
          <span class="legend-item"><i class="swatch swatch-office"></i>Oficina de Acreditación</span>
          <span class="legend-item"><i class="swatch swatch-building"></i>Edificio</span>
          <span class="legend-item"><i class="swatch swatch-path"></i>Sendero</span>
          <span class="legend-item"><i class="swatch swatch-service"></i>Acceso/Servicio</span>
          <span class="legend-item"><i class="swatch swatch-green"></i>Área verde</span>
          <span class="legend-item"><i class="swatch swatch-route"></i>Ruta a pie</span>
        </footer>
      </section>
    </div>`
  return { mapCard: root.querySelector<HTMLElement>('#map-card')! }
}
