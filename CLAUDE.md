# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Interactive campus map for UAGRM (Santa Cruz, Bolivia): search accreditation offices, inspect buildings/services, and compute walking routes. Vite + TypeScript (no framework) + MapLibre GL + Turf. UI copy and README are in Spanish; code identifiers and comments are in English. Deployed on Vercel (`vercel.json`, SPA rewrite to `index.html`).

## Commands

- `npm ci` — install (Node 20.19+ or 22.12+).
- `npm run dev` — Vite dev server.
- `npm run build` — `tsc` type-check, then `vite build` into `dist/`. This is the only automated check; there is no test runner or linter.
- `npm run preview` — serve the built `dist/`.

## Architecture

- `src/main.ts` — entry point and composition root. Loads data,.env builds the map, wires sidebar, popups, controls and the route planner together, and handles feature selection.
- `src/config.ts` — static configuration: `CAMPUS_SITES` (multiple campuses/provinces, each with center, zoom, radius and a fallback route origin), category/service labels, routing thresholds (`MAX_CONNECTOR_METERS`, `NEARBY_SERVICE_METERS`, ...).
- `src/map/layers.ts` — base style, MapLibre sources/layers, office markers, building highlight, route layer (`setRouteData`). `loadCampusData` fetches every name in `SOURCE_NAMES` from `public/data/<name>.geojson` at startup; adding a dataset means adding it to `SOURCE_NAMES` and the `SourceName`/`CampusData` types.
- `src/routing/dijkstra.ts` — builds a graph from `senderos.geojson` LineStrings (nodes keyed by exact coordinates, so paths must share vertices to connect), nearest-node snapping, Dijkstra, `computeRoute`, and `servicesNearRoute`.
- `src/routePlanner.ts` — route state machine: origin (GPS, map pick, or the active site's fallback entrance), destination place, drawing the route, and detecting which campus site the user is in.
- `src/ui/` — DOM-only UI: `shell.ts` renders the layout (and `isMobile`), `sidebar.ts` search/results/route panel, `popup.ts` feature popups, `controls.ts` map controls (zoom, compass, day/night).
- `src/types.ts` — shared types (`CampusData`, `CampusPlace`, `Route`, `RoutingGraph`, ...).

## Data

GeoJSON in `public/data/` (`acreditaciones`, `edificios`, `senderos`, `areas_verdes`, `servicios_punto`, `servicios_poligono`). Code depends on specific feature properties (e.g. `highway` on paths, filtered by pedestrian types); keep them when editing data. `.qmd` files are QGIS style sidecars. Data is sample data per the README.
