# Phase 3: Edge Middleware (Multi-Tenant Routing)

> **Context:** Read `IMPLEMENTATION_PLAN.md` for full code.
> **Depends on:** Phase 1 (shared types)
> **Estimated effort:** 30 minutes

## Goal

Create a Vercel/Cloudflare-compatible Edge Function that routes requests from `customer.com/sehmat/*` to the correct CDN bundle at `cdn.sehmat.io/bundles/*`.

## Why This Exists

Customers need asset requests to appear to come from their own domain for:
- **CSP compliance** — their Content Security Policy may block third-party script domains
- **Branding** — no visible `cdn.sehmat.io` URLs in network tab
- **Caching** — immutable versioned assets cached for 1 year at the edge

## Files to Create

### `middleware/edge/src/middleware.ts`

Rewrites `/sehmat/acme-quiz-v2/index.js` → `cdn.sehmat.io/bundles/acme-quiz-v2/index.js`. Adds:
- `Cache-Control: public, max-age=31536000, immutable` (1 year, assets use content hashing)
- `Access-Control-Allow-Origin: <requesting origin>` (CORS)
- `X-Content-Type-Options: nosniff` (security)
- Passes through `Accept-Encoding: br, gzip` for Brotli support

### `middleware/edge/package.json`

```json
{
  "name": "@sehmat/edge-middleware",
  "version": "0.1.0",
  "type": "module",
  "main": "src/middleware.ts"
}
```

### `middleware/edge/tsconfig.json`

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src"]
}
```

## Full Code

See `IMPLEMENTATION_PLAN.md` under "Phase 3 Files" for the complete `middleware.ts`.

## Verification

This middleware runs on Vercel/Cloudflare, so local verification is limited. Verify:
```bash
# TypeScript compiles
pnpm --filter @sehmat/edge-middleware build
# No errors
```

For runtime testing, deploy to Vercel/CF and test:
```bash
curl -I https://customer.com/sehmat/sample-quiz/index.html
# Should return 200 with Cache-Control: immutable
```

## Done Criteria
- [ ] `middleware/edge/src/middleware.ts` created with rewrite logic
- [ ] TypeScript compiles without errors
- [ ] Package.json and tsconfig.json present
