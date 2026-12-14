# YTM Performance Mode

**Tecnologías:** TypeScript, esbuild, Vitest · **Tests:** 21 · **Permisos:** solo `storage`

<img src="docs/capturas/popup.png" alt="Popup con modos y métricas" width="300">

Extensión Chromium Manifest V3 local para medir y reducir parte del costo de renderizado de **Likes (`list=LM`) y playlists largas** en `https://music.youtube.com/*`. Prioriza confiabilidad: DOM/CSS-first, isolated world y protección fail-closed del reproductor oficial.

## Qué hace

- Tres modos para A/B local:
  - **Control**: telemetría base; no descubre ni modifica listas.
  - **Telemetry-only**: ejecuta detección de ruta, descubrimiento y planificación, pero no agrega clases ni estilos.
  - **Optimized**: aplica containment solo a filas seguras cuando la lista alcanza el umbral (80 por defecto).
- Mide únicamente mientras el documento está visible:
  - frame gaps p50/p95/max y slow-frame ratio (`> 1.5 ×` la mediana calibrada);
  - long tasks, Long Animation Frames cuando Chromium las expone y layout shifts sin input reciente;
  - duración p95/max de callbacks propios, filas optimizadas y escrituras denegadas por la zona protegida.
- **Audio-first opt-in**, apagado por defecto y activo únicamente en modo Optimized. Usa el `ytmusic-av-toggle` renderizado, aplica como máximo una vez por transición de track y deja de insistir si no recibe una señal `playing` en 5 segundos.

Todos los datos quedan en `chrome.storage.local`. No hay telemetría remota, recursos remotos, service worker ni interceptación de red.

## Build y pruebas

Requiere Node.js/npm actuales.

```bash
npm install
npm test
npm run typecheck
npm run build
```

El resultado autocontenido queda en `dist/`. El build valida el permiso `storage`, el match exacto, top frame, isolated world y ausencia de recursos remotos.

## Carga manual en Brave

1. Ejecutá `npm run build`.
2. Abrí `brave://extensions`.
3. Activá **Developer mode**.
4. Elegí **Load unpacked / Cargar descomprimida**.
5. Seleccioná la carpeta `dist/` del proyecto.
6. Abrí o recargá `https://music.youtube.com/playlist?list=LM`.
7. Fijá la extensión para alternar modos y resetear métricas.

Si reconstruís, usá **Reload** en `brave://extensions` y recargá YouTube Music.

## Protocolo A/B reproducible

Compará siempre en este orden: **Control → Telemetry-only → Optimized**.

1. Dejá abierta **una sola pestaña de YouTube Music**: sin `tabs` ni service worker, varias pestañas compartirían el registro de métricas locales. Usá la misma ruta (idealmente `list=LM` o la misma playlist), cuenta, viewport, zoom, escala del SO y versión de Brave.
2. Cerrá paneles flotantes y mantené constantes DevTools abierto/cerrado, calidad y estado audio/video.
3. En cada modo, reseteá métricas, esperá 10 segundos visibles y hacé el mismo recorrido de scroll durante 60 segundos. No cambies de track durante la pasada de scroll.
4. Repetí cada modo al menos tres veces, alternando el orden en una segunda serie para reducir sesgo térmico/cache. Compará medianas, no la mejor corrida.
5. Registrá frame p95/max, slow-frame ratio, long tasks/LoAF, layout shift, observer p95/max y filas optimizadas. Una mejora válida debe bajar frame gaps sin aumentar layout shift ni observer p95 de forma material.
6. Para atribución real, capturá además la misma interacción en DevTools Performance y Brave Task Manager.

Presupuesto inicial sugerido — no una promesa universal:

- slow-frame ratio optimizado `≤ 15%`;
- callback propio p95 `≤ 4 ms`;
- regresión de layout shift frente a Control `≤ 0.005`;
- cero escrituras aceptadas sobre player/media; cualquier intento incrementa `denied player writes` y se omite.

## Arquitectura de seguridad

- Content script estático, `world: ISOLATED`, match único `https://music.youtube.com/*`, `all_frames: false`.
- Permiso único: `storage`, necesario para configuración, métricas y reset entre popup/content script.
- Señales de navegación: Navigation API informativa si existe, `yt-navigate-start`, `yt-navigate-finish`, `popstate` y dedupe por URL. **No** se parchea `history`.
- Discovery observer temporal `childList/subtree`; al encontrar `ytmusic-playlist-shelf-renderer > #contents`, se reemplaza por un observer route-scoped `childList, subtree:false`.
- Coalescing por `requestAnimationFrame`: una fase de lecturas/plan y una fase posterior de escrituras; cada cambio de ruta invalida generaciones anteriores.
- Allowlist estricta: solo filas directas `ytmusic-responsive-list-item-renderer`. La queue queda fuera hasta ser validada por separado.
- Se excluyen foco, selección, drag, menús abiertos, overflow scrollable, sticky/fixed y animaciones activas.
- Antes de **cada** escritura se verifica que el destino no sea ni contenga ni esté dentro de `audio`, `video`, `#movie_player` o `ytmusic-player`. Ante error de inspección se deniega.
- Cleanup exacto de clases `ytm-pm-*` y de la custom property propia al cambiar de ruta/modo.

No se parchean timers, fetch/XHR, History, Polymer, APIs privadas del player ni `document.createElement`. No se oculta el panel principal y no se bloquea red.

## Límites honestos

- Esto **no es virtualización**: `content-visibility` evita trabajo offscreen, pero no elimina nodos ni garantiza menor memoria del DOM.
- No reduce latencia del backend, tiempos de API ni descarga de thumbnails.
- JavaScript web no atribuye de forma completa decode, raster, paint, GPU, dropped frames reales, CPU o memoria por proceso. Eso requiere DevTools/Task Manager.
- Long Animation Frames es una señal proxy y su disponibilidad depende de Chromium; la atribución de scripts de extensiones aisladas puede ser limitada.
- YouTube Music no ofrece un contrato público estable para sus custom elements. Los selectores son deliberadamente pocos; si cambian, el comportamiento esperado es no optimizar.
- Audio-first depende de un toggle visible/reconocible y de una señal `playing`; si falta cualquiera, falla sin reintentos para ese track.

## Fuentes y licencias

Implementación original; no se copió código de estos proyectos.

- [Chrome: content scripts e isolated worlds](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)
- [Chrome: Manifest V3](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
- [Chrome: storage](https://developer.chrome.com/docs/extensions/reference/api/storage)
- [MDN: `content-visibility`](https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility)
- [MDN: `contain-intrinsic-block-size`](https://developer.mozilla.org/en-US/docs/Web/CSS/contain-intrinsic-block-size)
- [MDN: PerformanceObserver](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceObserver)
- [MDN: Navigation API](https://developer.mozilla.org/en-US/docs/Web/API/Navigation_API)
- [web.dev: Long Animation Frames](https://web.dev/articles/long-animation-frames)
- [BetterYTM](https://github.com/BetterYTM/BetterYTM) — referencia de investigación de selectores; AGPL-3.0-or-later.
- [Thunderarea/music-mode-for-youtube](https://github.com/Thunderarea/music-mode-for-youtube) — solo investigación; código source-available propietario según su licencia actual.
- [pear-desktop](https://github.com/pear-devs/pear-desktop) — patrones investigados, no copiados; MIT con componentes vendorizados sujetos a sus avisos.

La evidencia TDD de esta implementación está en [`docs/tdd-evidence.md`](docs/tdd-evidence.md).

## Origen

Código reconstruido el 13/12/2026 a partir del historial de desarrollo con Codex, porque no se conservó la carpeta original. Pasan el typecheck y los 21 tests. Se añadió `@types/node` para el typecheck de los tests.

## Licencia

[MIT](LICENSE).
