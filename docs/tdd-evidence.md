# Evidencia TDD — 2026-07-15

## Baseline

- Scope autorizado: `C:\Users\Leon\Documents\others\ytm-performance-mode`.
- `Test-Path` devolvió `false`: el directorio no existía.
- No había suite ni build que ejecutar. No se leyó, modificó ni revirtió `youtube-music-portraits`.

## RED 1 — dominio puro antes de la lógica

Primero se crearon `package.json`, configuración Vitest/TypeScript y `tests/domain.test.ts`; todavía no existía `src/domain/index.ts`.

```text
> npm test
Test Files  1 failed (1)
Tests       no tests
Error: Failed to resolve import "../src/domain/index" from "tests/domain.test.ts".
Exit code: 1
```

La especificación cubría rutas, reducer de ruta, protección fail-closed, containment/mediana/outliers, mutaciones, frames 60/120/144 Hz y visibilidad, frontera long-work 50 ms, comparación/presupuestos, audio-first one-shot y normalización del popup.

## RED 2 — invariantes MV3 antes del runtime

Después del dominio se agregó `tests/invariants.test.ts` antes de crear manifest, content script o CSS.

```text
> npm test
Test Files  1 failed | 1 passed (2)
Tests       3 failed | 18 passed (21)
ENOENT: manifest.json
ENOENT: src/content.ts
ENOENT: src/optimized.css
Exit code: 1
```

## GREEN

Resultado registrado después de implementar dominio y runtime:

```text
> npm test
Test Files  2 passed (2)
Tests       21 passed (21)
Exit code: 0

> npm run typecheck
Exit code: 0
```

## RED/GREEN 3 — continuidad al ocultar la pestaña

La revisión detectó que Chromium puede suspender rAF sin entregar un callback oculto; el primer frame visible podía absorber todo ese intervalo. Primero se agregó una aserción de reset por `visibilitychange`:

```text
> npm test -- tests/invariants.test.ts
Tests  1 failed | 2 passed (3)
Expected src/content.ts to contain a visibilitychange reset
Exit code: 1
```

Luego se agregó el reset de continuidad y la misma corrida quedó en `3 passed`, exit code 0.

## GREEN final

Corrida conjunta final:

```text
> npm test
Test Files  2 passed (2)
Tests       21 passed (21)
Exit code: 0

> npm run typecheck
Exit code: 0

> npm run build
Exit code: 0
```

Auditoría posterior del artefacto:

```text
ManifestVersion: 3
Permissions: storage
Matches: https://music.youtube.com/*
AllFrames: false
World: ISOLATED
HasBackground: false
HasHostPermissions: false
HasWebAccessibleResources: false
ForbiddenSourceHits: 0
dist: content.js, manifest.json, optimized.css, popup.css, popup.html, popup.js
```
