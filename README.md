# Mapa de oficinas de acreditación UAGRM

Mapa web interactivo del campus de la Universidad Autónoma Gabriel René Moreno (UAGRM). Permite buscar oficinas de acreditación, consultar información de edificios y servicios, y calcular recorridos peatonales sobre los senderos incluidos en el proyecto.

> Los datos geográficos incluidos son de ejemplo. Verifique ubicaciones y recorridos antes de utilizarlos para desplazarse.

## Requisitos

- Node.js 20.19 o superior dentro de la versión 20, o 22.12 o superior, y npm.
- Un navegador moderno y conexión a internet para cargar las imágenes satelitales y las fuentes del mapa.

## Instalación y ejecución

Abra una terminal en la carpeta donde desea guardar el proyecto:

```bash
git clone https://github.com/velizjhamil/proyecto_sig.git
cd proyecto_sig
npm ci
npm run dev
```

Abra en el navegador la dirección local que muestra la terminal. Mantenga la terminal abierta mientras usa la aplicación; para detener el servidor, presione `Ctrl+C`.

## Cómo usar el mapa

1. Busque una oficina por nombre, facultad o sigla en el panel lateral.
2. Seleccione un resultado o su marcador para ver la información disponible. También puede seleccionar edificios, áreas verdes y servicios en el mapa.
3. Para calcular una ruta, indique un origen con **Mi ubicación**, **Elegir en mapa** o el selector de entradas. Abra una oficina y seleccione **Cómo llegar**.
4. Consulte la distancia, el tiempo estimado a pie y los servicios cercanos en el panel. Use **Limpiar ruta** para quitar el recorrido.

También puede acercar, alejar y orientar el mapa, y cambiar entre las vistas de día y noche. Para usar la ubicación del dispositivo, autorice el acceso en el navegador; si no está disponible, elija un punto o una entrada.

Las rutas se calculan a partir de la red de senderos incluida, con conexiones rectas entre esa red y los puntos de origen y destino. Son orientativas y no garantizan accesibilidad ni condiciones reales de tránsito.

## Compilación y vista previa

```bash
npm run build
npm run preview
```

El primer comando comprueba TypeScript y genera los archivos de producción en `dist/`. El segundo sirve esa compilación localmente; abra la dirección que indique la terminal. La vista previa requiere ejecutar antes la compilación.

## Datos y estructura

Los datos del mapa se encuentran en `public/data/` como archivos GeoJSON:

| Archivo | Contenido |
| --- | --- |
| `acreditaciones.geojson` | Oficinas de acreditación. |
| `edificios.geojson` | Edificios representados en 3D. |
| `senderos.geojson` | Red utilizada para calcular recorridos. |
| `areas_verdes.geojson` | Áreas verdes y canchas. |
| `servicios.geojson` | Servicios y entradas del campus. |

La aplicación carga estos cinco archivos al iniciar. Si se modifican, conserve un GeoJSON válido y revise las propiedades utilizadas por el código. Los senderos deben compartir vértices para formar una red conectada; una red incompleta puede impedir el cálculo de rutas.

El código principal está en `src/`: `main.ts` inicia la aplicación, `map/` define las capas, `routing/` calcula recorridos y `ui/` contiene la interfaz. El proyecto utiliza Vite, TypeScript, MapLibre GL y Turf.

## Solución de problemas

- **No aparece el mapa base o faltan etiquetas:** compruebe la conexión a internet y el acceso a Esri World Imagery y a las fuentes de MapLibre.
- **No se cargan las oficinas o las capas:** compruebe que los cinco archivos de `public/data/` existan y sean GeoJSON válido; revise también la consola del navegador.
- **No se encuentra una ruta:** pruebe otro origen y revise que los senderos estén conectados.
- **La ubicación no funciona:** revise los permisos del navegador. La geolocalización requiere un contexto seguro, como `localhost` o HTTPS.
