# Phase 2: Client SDKs (Loader + Experience SDK)

> **Context:** Read `IMPLEMENTATION_PLAN.md` for full code. Read `plans/phase-1-foundation.md` to understand the monorepo structure.
> **Depends on:** Phase 1 (monorepo + `@sehmat/bridge` must be built first)
> **Estimated effort:** 3-4 hours

## Goal

Build the two browser-side packages:
1. **`@sehmat/loader`** — the `<script>` tag customers paste into their page. Creates iframes, manages handshake, proxies telemetry. Must be **< 10KB gzipped**.
2. **`@sehmat/exp-sdk`** — the library experience developers import inside their games/quizzes. Provides `init()`, `track()`, `resize()`.

## Key Design Decisions

- **iframe-only** (no Shadow DOM) — complete crash/style isolation, CSP-safe
- **Auto-placement** — Loader reads `data-position` from script tag, creates iframe at that DOM position automatically. Customer doesn't need `<ins>` tags.
- **Extensible tracking** — `track(category, action, payload?)` where `action` is any free-form string
- **Auto-resize** — Experience sends `RESIZE` message with desired height, Loader resizes iframe

## Files to Create

### Loader Package (`packages/loader/`)

| File | Purpose |
|---|---|
| `src/watchdog.ts` | 3s timer per experience. If SEHMAT_INIT not received, fires Ghost Mode callback. |
| `src/transport.ts` | Batches events (10 max or 2s flush). Uses `fetch(keepalive)` mid-session, `sendBeacon` on exit. |
| `src/SehmatLoader.ts` | Core orchestrator: auto-placement (`data-position`), iframe creation, postMessage handshake, RESIZE handling, Ghost Mode, telemetry proxy. |
| `src/index.ts` | IIFE entry point — auto-reads `data-*` attributes from script tag, creates SehmatLoader, calls `autoPlace()` and `scan()`. |
| `build.mjs` | esbuild config: bundle as IIFE, minify, **fail build if > 10KB gzipped**. |
| `package.json` | Name: `@sehmat/loader`, depends on `@sehmat/bridge: workspace:*` |
| `tsconfig.json` | Extends `../../tsconfig.base.json` |

### Experience SDK Package (`packages/exp-sdk/`)

| File | Purpose |
|---|---|
| `src/SehmatExperience.ts` | `init()` fires SEHMAT_INIT, waits for CONFIG, starts heartbeat. `track(category, action, payload?)` sends TELEMETRY. `resize(height)` sends RESIZE. `destroy()` cleans up. |
| `src/index.ts` | Exports singleton `Sehmat` instance + `EventCategory` enum. |
| `build.mjs` | esbuild: ESM format, minified. |
| `package.json` | Name: `@sehmat/exp-sdk`, depends on `@sehmat/bridge: workspace:*` |
| `tsconfig.json` | Extends `../../tsconfig.base.json` |

## Critical Implementation Details

### Loader Auto-Placement Logic
The `autoPlace(expId, position)` method handles:
- `after:#selector` → `insertBefore(container, target.nextSibling)`
- `before:#selector` → `insertBefore(container, target)`
- `replace:#selector` → use the matched element as container
- `modal` → create fixed overlay with backdrop
- `bottom-right` → create fixed-position widget
- _(omitted)_ → append to `<body>`

### Watchdog → Ghost Mode
- Watchdog starts 3000ms timer when iframe is created
- If experience calls `Sehmat.init()` → sends SEHMAT_INIT → Watchdog cancels timer
- If timer fires → Ghost Mode: remove iframe, show `data-fallback-src` image or `display:none`
- **Customer's page must NEVER show an error because of us**

### iframe Sandbox
```html
<iframe sandbox="allow-scripts allow-same-origin" loading="lazy" allow="autoplay">
```
- `allow-scripts` — experience JS can run
- `allow-same-origin` — postMessage works
- No `allow-forms`, `allow-popups` — security

### Transport Exit Tracking
```typescript
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') this.flushBeacon();
});
```

## Full Code

All file contents are in `IMPLEMENTATION_PLAN.md` under "Phase 2 Files". Copy them exactly.

## Verification

```bash
# Build both packages
pnpm --filter @sehmat/loader build
pnpm --filter @sehmat/exp-sdk build

# Loader size check (printed by build.mjs):
# ✅ sehmat-loader.js: X.XX KB raw, X.XX KB gzipped
# MUST be under 10KB gzipped — build will fail if exceeded
```

## Done Criteria
- [ ] `@sehmat/loader` builds, output at `packages/loader/dist/sehmat-loader.js`
- [ ] Loader is **< 10KB gzipped** (build fails otherwise)
- [ ] `@sehmat/exp-sdk` builds, output at `packages/exp-sdk/dist/index.js`
- [ ] Both packages successfully import from `@sehmat/bridge`
