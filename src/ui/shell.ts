import { ICONS } from './icons'

export const isMobile = () => window.matchMedia('(max-width: 640px)').matches

/** Renders the static page skeleton: institutional header, side panel card and map card. */
export function renderShell(root: HTMLElement) {
  root.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <span class="brand-badge">${ICONS.campus}</span>
        <div class="brand-text">
          <h1>CAMPUS UNIVERSITARIO · U.A.G.R.M.</h1>
          <p>Oficinas, edificios, servicios y rutas peatonales</p>
        </div>
      </div>
      <div class="topbar-actions">
        <button id="theme-btn" class="topbar-btn" type="button" aria-pressed="false" title="Tema del mapa: automático">${ICONS.moon}<span>Auto</span></button>
      </div>
    </header>
    <div class="layout">
      <aside id="panel" class="panel card" aria-label="Lugares del Campus">
        <div class="panel-fixed">
          <div class="site-bar">
            <label class="site-label" for="site-select">${ICONS.pin}<span>Sede</span></label>
            <select id="site-select" class="site-select" aria-label="Seleccionar sede o provincia"></select>
          </div>
          <div class="search-box">
            ${ICONS.search}
            <label class="sr-only" for="search-input">Buscar oficina, edificio o servicio</label>
            <input id="search-input" class="search-input" type="search" placeholder="Buscar oficina, edificio o servicio" autocomplete="off" />
          </div>
          <section class="route-planner" aria-labelledby="route-title">
            <div class="route-planner-head">
              <h2 id="route-title" class="section-title">Ruta peatonal</h2>
              <span class="route-hint">1. Origen · 2. Destino</span>
            </div>
            <div class="route-actions">
              <button id="use-gps" class="action-btn" type="button" data-action="locate">${ICONS.gps}<span>Mi ubicación</span></button>
              <button id="pick-origin" class="action-btn" type="button" aria-pressed="false">${ICONS.pin}<span>Elegir en mapa</span></button>
            </div>
            <dl id="route-status" class="route-status">
              <dt><i class="status-dot is-origin"></i>Inicio</dt><dd id="origin-status">Sin definir</dd>
              <dt><i class="status-dot is-dest"></i>Destino</dt><dd id="destination-status">Elige un lugar o pulsa ruta</dd>
            </dl>
            <p id="route-notice" class="route-notice" role="status" hidden></p>
            <section id="route-card" class="route-card" aria-live="polite" aria-label="Resumen de la ruta" hidden></section>
          </section>
          <div class="filter-tabs" role="tablist" aria-label="Filtrar lugares">
            <button class="filter-tab is-active" type="button" data-filter="oficina" role="tab" aria-selected="true">Oficinas</button>
            <button class="filter-tab" type="button" data-filter="edificio" role="tab" aria-selected="false">Edificios</button>
            <button class="filter-tab" type="button" data-filter="otros" role="tab" aria-selected="false">Otros ▾</button>
          </div>
          <div id="other-filters" class="subfilter-tabs" role="group" aria-label="Categorías en Otros" hidden>
            <button class="subfilter-tab is-active" type="button" data-subfilter="all" aria-pressed="true">Todo</button>
            <button class="subfilter-tab" type="button" data-subfilter="servicio" aria-pressed="false">Servicios</button>
            <button class="subfilter-tab" type="button" data-subfilter="area_verde" aria-pressed="false">Áreas verdes</button>
          </div>
          <div class="list-header">
            <h2 id="list-title" class="section-title">Oficinas de acreditación</h2>
            <span id="office-count" class="count-badge">0 oficinas</span>
          </div>
        </div>
        <ul id="office-list" class="office-list" aria-live="polite"></ul>
        <small class="note">Datos geográficos del campus UAGRM</small>
      </aside>
      <section id="map-card" class="map-card card">
        <main id="map" aria-label="Mapa del Campus UAGRM"></main>
        <button id="panel-toggle" class="panel-toggle" type="button" aria-controls="panel" aria-expanded="true">&lt; Ocultar panel</button>
        <nav class="quick-actions" aria-label="Acciones rápidas">
          <button id="toggle-3d" class="fab is-active" type="button" title="Cambiar a vista 2D" aria-pressed="true">${ICONS.cube}<span>3D</span></button>
          <button id="recenter" class="fab" type="button" title="Centrar en el campus">${ICONS.target}</button>
          <button id="fullscreen" class="fab" type="button" title="Pantalla completa" aria-pressed="false">${ICONS.expand}</button>
          <button id="locate-fab" class="fab" type="button" title="Mi ubicación (GPS)" data-action="locate">${ICONS.gps}</button>
        </nav>
        <footer class="legend" aria-label="Leyenda">
          <span class="legend-item"><i class="swatch swatch-office"></i>Oficina</span>
          <span class="legend-item"><i class="swatch swatch-faculty"></i>Facultad</span>
          <span class="legend-item"><i class="swatch swatch-building"></i>Edificio</span>
          <span class="legend-item"><i class="swatch swatch-service"></i>Servicio</span>
          <span class="legend-item"><i class="swatch swatch-amenity"></i>Parqueo / Área</span>
          <span class="legend-item"><i class="swatch swatch-path"></i>Sendero</span>
          <span class="legend-item"><i class="swatch swatch-green"></i>Área verde</span>
          <span class="legend-item"><i class="swatch swatch-route"></i>Ruta a pie</span>
        </footer>
      </section>
    </div>`
  return { mapCard: root.querySelector<HTMLElement>('#map-card')! }
}
