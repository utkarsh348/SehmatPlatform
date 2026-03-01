# Phase 1: Foundation (Monorepo + Shared Types)

> **Context:** Read `IMPLEMENTATION_PLAN.md` in the project root first for full system context.
> **Depends on:** Nothing — this is the first phase.
> **Estimated effort:** 1 hour

## Goal

Set up the pnpm monorepo and create `@sehmat/bridge` (shared types and constants). Every other phase imports from this package.

## Files to Create

### 1. `package.json` (root)

Root monorepo config. `"private": true` prevents accidental npm publish. `pnpm -r` runs scripts across all workspace packages in dependency order.

```json
{
  "name": "sehmat-platform",
  "private": true,
  "scripts": {
    "build": "pnpm -r build",
    "test": "pnpm -r test",
    "dev:ingest": "docker compose up -d"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "esbuild": "^0.21.0",
    "vitest": "^1.6.0"
  }
}
```

### 2. `pnpm-workspace.yaml`

Declares which folders contain workspace packages. Any folder inside these globs with a `package.json` becomes a linkable workspace member.

```yaml
packages:
  - "packages/*"
  - "services/*"
  - "middleware/*"
```

### 3. `tsconfig.base.json`

Shared TypeScript config inherited by all packages. `ES2022` target gives native `structuredClone`, `at()`, async iterators. `"moduleResolution": "bundler"` is optimized for esbuild. `"strict": true` catches null errors and type mismatches at compile time. `"declaration": true` generates `.d.ts` files for cross-package type checking.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "outDir": "dist",
    "rootDir": "src",
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true
  }
}
```

### 4. `packages/bridge/src/types.ts`

All shared interfaces and enums — the "language" every component speaks. See `IMPLEMENTATION_PLAN.md` for the complete file with inline comments. Key types:

- `MessageType` enum: `SEHMAT_INIT`, `SEHMAT_CONFIG`, `HEARTBEAT`, `TELEMETRY`, `RESIZE`, `DESTROY`
- `EventCategory` enum: `IMPRESSION`, `INTERACTION`, `CONVERSION`, `SYSTEM` (fixed, 4 values)
- `ITelemetryEvent`: includes `event_category` (enum), `event_action` (free-form string), `payload` (any JSON)
- `ISehmatConfig`: brand data, environment, API endpoint
- `IPostMessage<T>`: wrapper with `namespace: 'sehmat'` for filtering
- `IResizeData`: `{ height: number }` for iframe auto-sizing

### 5. `packages/bridge/src/constants.ts`

Protocol constants: `WATCHDOG_TIMEOUT_MS = 3000`, `HEARTBEAT_INTERVAL_MS = 1000`, `MESSAGE_NAMESPACE = 'sehmat'`, `BATCH_SIZE = 10`, `BATCH_FLUSH_INTERVAL_MS = 2000`, `INGEST_PATH = '/v1/ingest'`.

### 6. `packages/bridge/src/index.ts`

Re-exports everything from types and constants.

### 7. `packages/bridge/package.json`

```json
{
  "name": "@sehmat/bridge",
  "version": "0.1.0",
  "type": "module",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "scripts": { "build": "tsc -p tsconfig.json" }
}
```

### 8. `packages/bridge/tsconfig.json`

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src"]
}
```

## Verification

```bash
cd c:\Users\utkar\Desktop\Sehmat\SehmatPlatform
pnpm install
pnpm --filter @sehmat/bridge build
# Expected: compiles without errors, dist/ folder created with .js + .d.ts files
```

## Done Criteria
- [ ] Root `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json` exist
- [ ] `@sehmat/bridge` builds successfully with `pnpm --filter @sehmat/bridge build`
- [ ] `dist/types.js`, `dist/constants.js`, `dist/index.js` and their `.d.ts` counterparts are generated
