# Sehmat Platform — Master Implementation Plan

> **For agents:** Read this file first for full system context. Then read your specific `plans/phase-N.md` for step-by-step instructions.
> **For humans:** Every code block has inline comments explaining each line.

---

## System Overview

Sehmat is an infrastructure layer that lets companies embed interactive experiences (games, quizzes, simulations) on their websites via a single `<script>` tag. This plan builds: the embed SDK (Loader), the experience developer SDK, the analytics ingestion pipeline, and the supporting infrastructure.

**What we build:** Loader SDK → Experience SDK → Edge Middleware → Ingestion API → Worker → ClickHouse schema → Docker environment  
**What we don't build:** Actual games, customer dashboard, CLI deploy tool, asset registry automation

### Integration Flow
```
Customer pastes: <script src="loader.js" data-key="abc" data-id="quiz" data-position="after:#hero">
  → Loader reads data-* attributes
  → Loader creates iframe → cdn.sehmat.io/bundles/quiz/index.html
  → Experience loads, calls Sehmat.init() → handshake via postMessage
  → User plays → Sehmat.track('INTERACTION', 'ad_click', { ad_id: 'x' })
  → Events flow: Experience → postMessage → Loader → fetch(keepalive) → API → Redis → Worker → ClickHouse
```

### Why iframe (not Shadow DOM)
- **JS crash isolation:** Experience crash cannot affect customer's page
- **Complete style isolation:** Nothing leaks in or out
- **CSP safe:** Bypasses host page's Content Security Policy
- **Simpler DX:** Experience devs build a normal HTML page
- **Industry standard:** YouTube, Typeform, Stripe, Intercom all use iframes

---

## Extensible Event System

Events use a **two-level** design so game developers can track anything without code changes or schema migrations:

```typescript
// Developer API:
Sehmat.track(category, action, payload?)

// Examples — ALL of these work without any changes to the SDK or schema:
Sehmat.track('IMPRESSION',  'screen_viewed',      { screen: 'intro' });
Sehmat.track('INTERACTION', 'clicked_start',       {});
Sehmat.track('INTERACTION', 'ad_click',            { ad_id: 'banner-1', revenue: 0.50 });
Sehmat.track('INTERACTION', 'time_milestone',      { seconds: 30 });
Sehmat.track('CONVERSION',  'discount_redeemed',   { code: 'SAVE20', value: 20 });
Sehmat.track('CONVERSION',  'form_submitted',      { email_captured: true });
```

| Part | Type | Purpose |
|---|---|---|
| **`category`** | Fixed enum (4 values) | High-level funnel stage: `IMPRESSION`, `INTERACTION`, `CONVERSION`, `SYSTEM` |
| **`action`** | Free-form string | What specifically happened — devs invent these freely, no restrictions |
| **`payload`** | Arbitrary JSON object | Extra context — any shape, any data |

---

## Technology Stack

| Component | Tech | License | Why |
|---|---|---|---|
| Monorepo | pnpm workspaces | MIT | Zero-config linking |
| Bundler | esbuild | MIT | <10KB output, 10ms builds |
| Language | TypeScript | Apache 2.0 | Shared types everywhere |
| Tests | Vitest | MIT | Native TS, fast |
| HTTP | Fastify | MIT | 30K req/sec |
| Queue | Redis Streams | AGPLv3 | At-least-once delivery |
| Analytics DB | ClickHouse | Apache 2.0 | 10-100x cheaper than PG for analytics |
| GeoIP | geoip-lite + GeoLite2 | Apache 2.0 / CC BY-SA 4.0 | Free, in-memory |
| UA Parsing | ua-parser-js | MIT | Structured device data |
| Containers | Docker Compose | Apache 2.0 | Local dev |

✅ All open-source or free-tier. Zero licensing costs.

---

## Directory Structure
```
SehmatPlatform/
├── package.json                  # Root monorepo config
├── pnpm-workspace.yaml           # Declares workspace packages
├── tsconfig.base.json            # Shared TypeScript settings
├── docker-compose.yml            # Local dev: API + Redis + ClickHouse
├── packages/
│   ├── bridge/                   # @sehmat/bridge — shared types & constants
│   │   ├── src/types.ts          # All interfaces, enums, message types
│   │   ├── src/constants.ts      # Protocol constants (timeouts, batch sizes)
│   │   ├── src/index.ts          # Re-exports everything
│   │   ├── package.json
│   │   └── tsconfig.json
│   ├── loader/                   # @sehmat/loader — embed SDK (<10KB gzip)
│   │   ├── src/SehmatLoader.ts   # Core: auto-placement, iframe, handshake
│   │   ├── src/watchdog.ts       # 3s timeout → Ghost Mode
│   │   ├── src/transport.ts      # sendBeacon + fetch batching
│   │   ├── src/index.ts          # IIFE self-init entry point
│   │   ├── build.mjs             # esbuild config with size gate
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── exp-sdk/                  # @sehmat/exp-sdk — experience developer SDK
│       ├── src/SehmatExperience.ts  # init(), track(), resize(), heartbeat
│       ├── src/index.ts
│       ├── build.mjs
│       ├── package.json
│       └── tsconfig.json
├── middleware/edge/              # Multi-tenant edge routing
│   ├── src/middleware.ts         # Vercel/CF Edge Function
│   ├── package.json
│   └── tsconfig.json
├── services/ingest/              # Ingestion pipeline
│   ├── src/server.ts             # Fastify POST /v1/ingest
│   ├── src/worker.ts             # Redis consumer → ClickHouse
│   ├── src/config.ts             # Environment config
│   ├── sql/001_events.sql        # ClickHouse DDL
│   ├── Dockerfile
│   ├── package.json
│   └── tsconfig.json
└── examples/
    ├── test-embed.html           # Single-script-tag demo
    └── sample-quiz/              # Sample experience
        ├── index.html
        └── main.js
```

---

## Phase Overview

| Phase | What | Depends On | Effort |
|---|---|---|---|
| **1** | Monorepo scaffold + `@sehmat/bridge` | Nothing | 1 hr |
| **2** | `@sehmat/loader` + `@sehmat/exp-sdk` | Phase 1 | 3-4 hrs |
| **3** | Edge middleware | Phase 1 | 30 min |
| **4** | Ingestion API + Worker + ClickHouse | Phase 1 | 2-3 hrs |
| **5** | Examples + end-to-end verification | All phases | 1 hr |

> Phases 2, 3, 4 can run **in parallel** (all only depend on Phase 1).

---

## Complete Code Reference

### Phase 1 Files

#### `package.json` (root)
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

#### `pnpm-workspace.yaml`
```yaml
packages:
  - "packages/*"
  - "services/*"
  - "middleware/*"
```

#### `tsconfig.base.json`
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

#### `packages/bridge/src/types.ts`
```typescript
// === MESSAGE TYPES ===
// The "verbs" of the Loader ↔ Experience postMessage protocol.
export enum MessageType {
  SEHMAT_INIT   = 'SEHMAT_INIT',    // Experience → Loader: "I'm ready, send me config"
  SEHMAT_CONFIG = 'SEHMAT_CONFIG',  // Loader → Experience: "Here's brand data + settings"
  HEARTBEAT     = 'HEARTBEAT',      // Experience → Loader: "I'm still running" (prevents Watchdog kill)
  TELEMETRY     = 'TELEMETRY',      // Experience → Loader: "User did something"
  RESIZE        = 'RESIZE',         // Experience → Loader: "Change my iframe height to X"
  DESTROY       = 'DESTROY',        // Either direction: "Shut down gracefully"
}

// === EVENT CATEGORIES ===
// Fixed set of 4 high-level funnel stages. Rarely changes.
// Used for aggregate analysis: impressions → interactions → conversions
export enum EventCategory {
  IMPRESSION  = 'IMPRESSION',    // User saw something (screen load, widget appear)
  INTERACTION = 'INTERACTION',   // User did something (click, swipe, answer)
  CONVERSION  = 'CONVERSION',    // User completed a goal (form submit, purchase)
  SYSTEM      = 'SYSTEM',        // Internal events (errors, heartbeat, performance)
}

// === CORE INTERFACES ===

// A single telemetry event: browser → API → ClickHouse
export interface ITelemetryEvent {
  exp_id: string;                         // Which experience: "acme-quiz-v2"
  session_id: string;                     // Unique per-visitor session
  event_category: EventCategory;          // Funnel stage: IMPRESSION | INTERACTION | CONVERSION | SYSTEM
  event_action: string;                   // Free-form: "ad_click", "level_complete", anything
  payload: Record<string, unknown>;       // Arbitrary extra data: { score: 85, ad_id: "x" }
  timestamp: number;                      // Unix ms when event occurred in browser
  perf_timing: number;                    // Performance.now() — ms since page load
  visibility_state: string;               // document.visibilityState — "visible" or "hidden"
}

// Config sent from Loader → Experience during handshake
export interface ISehmatConfig {
  exp_id: string;            // Experience identifier
  customer_id: string;       // Customer who embedded this
  api_endpoint: string;      // Where telemetry goes: "https://api.sehmat.io/v1/ingest"
  brand: {                   // Customer branding for the experience
    primary_color: string;
    logo_url: string;
    company_name: string;
  };
  environment: 'production' | 'staging' | 'development';
}

// Wrapper for all postMessage communication
export interface IPostMessage<T = unknown> {
  namespace: string;         // Always "sehmat" — filters out unrelated messages
  type: MessageType;         // Which message this is
  data: T;                   // The payload
  timestamp: number;         // When the message was sent
}

// Resize message data
export interface IResizeData {
  height: number;            // Desired iframe height in pixels
}
```

#### `packages/bridge/src/constants.ts`
```typescript
// If experience doesn't fire SEHMAT_INIT within this time, Watchdog kills it.
// 3s is generous — well-built experience loads in <500ms, but accounts for slow networks.
export const WATCHDOG_TIMEOUT_MS = 3000;

// How often experience sends "I'm still alive" heartbeat.
// 1s is frequent enough to detect crashes quickly but doesn't spam.
export const HEARTBEAT_INTERVAL_MS = 1000;

// Namespace prefix for all postMessage events.
// Distinguishes Sehmat messages from any other postMessage traffic on the host page.
export const MESSAGE_NAMESPACE = 'sehmat';

// Telemetry batching config.
// Sends up to 10 events at once, OR flushes every 2 seconds — whichever comes first.
export const BATCH_SIZE = 10;
export const BATCH_FLUSH_INTERVAL_MS = 2000;

// API paths
export const INGEST_PATH = '/v1/ingest';
```

#### `packages/bridge/src/index.ts`
```typescript
export * from './types.js';
export * from './constants.js';
```

#### `packages/bridge/package.json`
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

---

### Phase 2 Files

#### `packages/loader/src/watchdog.ts`
```typescript
import { WATCHDOG_TIMEOUT_MS } from '@sehmat/bridge';

// Watchdog ensures a broken experience never degrades the host page.
// Starts a 3s timer per experience. If no SEHMAT_INIT arrives, fires Ghost Mode.
// This is critical for customer trust — their page must never break because of us.

type WatchdogEntry = {
  timerId: ReturnType<typeof setTimeout>;
  container: HTMLElement;
};

export class Watchdog {
  private timers = new Map<string, WatchdogEntry>();
  private onTimeoutCallback: ((expId: string, container: HTMLElement) => void) | null = null;

  // Register a callback that fires when an experience times out
  onTimeout(cb: (expId: string, container: HTMLElement) => void): void {
    this.onTimeoutCallback = cb;
  }

  // Start watching. If cancel() isn't called within 3s, the callback fires.
  start(expId: string, container: HTMLElement): void {
    this.clear(expId);
    const timerId = setTimeout(() => {
      this.onTimeoutCallback?.(expId, container);
      this.timers.delete(expId);
    }, WATCHDOG_TIMEOUT_MS);
    this.timers.set(expId, { timerId, container });
  }

  // Experience proved it's alive — cancel the kill timer
  cancel(expId: string): void {
    this.clear(expId);
  }

  clear(expId: string): void {
    const entry = this.timers.get(expId);
    if (entry) {
      clearTimeout(entry.timerId);
      this.timers.delete(expId);
    }
  }

  clearAll(): void {
    for (const [id] of this.timers) this.clear(id);
  }
}
```

#### `packages/loader/src/transport.ts`
```typescript
import { ITelemetryEvent, BATCH_SIZE, BATCH_FLUSH_INTERVAL_MS, INGEST_PATH } from '@sehmat/bridge';

// Transport layer batches telemetry events and sends them to the API.
//
// Two HTTP mechanisms:
// 1. fetch(keepalive: true) — for mid-session events. keepalive ensures the
//    request completes even if user navigates away mid-flight.
// 2. navigator.sendBeacon — for exit events (page unload). Beacons are
//    guaranteed to be sent by the browser during page teardown.
//
// Why batch? A single request with 10 events is cheaper than 10 separate requests.

export class Transport {
  private queue: ITelemetryEvent[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private endpoint: string;
  private customerKey: string;

  constructor(apiEndpoint: string, customerKey: string) {
    // Build the full ingest URL from the base API endpoint
    this.endpoint = apiEndpoint.replace(/\/$/, '') + INGEST_PATH;
    this.customerKey = customerKey;

    // When user is about to leave the page, flush everything via sendBeacon
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.flushBeacon();
      });
    }
  }

  // Queue an event for batched sending
  enqueue(event: ITelemetryEvent): void {
    this.queue.push(event);
    if (this.queue.length >= BATCH_SIZE) {
      this.flush();              // Batch full, send now
    } else if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => this.flush(), BATCH_FLUSH_INTERVAL_MS);
    }
  }

  // Send queued events via fetch (mid-session)
  private async flush(): Promise<void> {
    if (this.flushTimer) { clearTimeout(this.flushTimer); this.flushTimer = null; }
    if (this.queue.length === 0) return;

    const batch = this.queue.splice(0);  // Take all queued events
    try {
      await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${this.customerKey}` },
        body: JSON.stringify(batch),
        keepalive: true,  // Survives page navigation
      });
    } catch {
      this.queue.unshift(...batch);  // On failure, put back for retry
    }
  }

  // Send via sendBeacon (exit events — reliable during page unload)
  private flushBeacon(): void {
    if (this.queue.length === 0) return;
    const batch = this.queue.splice(0);
    navigator.sendBeacon(this.endpoint,
      new Blob([JSON.stringify({ events: batch, token: this.customerKey })], { type: 'application/json' })
    );
  }

  destroy(): void {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushBeacon();  // Send remaining events
  }
}
```

#### `packages/loader/src/SehmatLoader.ts`
```typescript
import {
  MessageType, ISehmatConfig, ITelemetryEvent, IPostMessage, IResizeData,
  MESSAGE_NAMESPACE,
} from '@sehmat/bridge';
import { Watchdog } from './watchdog.js';
import { Transport } from './transport.js';

// SehmatLoader is the heart of the embed SDK.
// When the customer adds our <script> tag, this class:
// 1. Reads data-* attributes for config and auto-placement
// 2. Creates an iframe for the experience (isolated, crash-safe)
// 3. Manages the postMessage handshake (INIT → CONFIG → HEARTBEAT)
// 4. Listens for RESIZE messages to auto-size the iframe
// 5. Proxies all telemetry events to the ingestion API
// 6. Monitors health via Watchdog, triggers Ghost Mode on failure

export interface LoaderConfig {
  api_endpoint: string;     // e.g., "https://api.sehmat.io"
  customer_id: string;
  customer_key: string;     // Auth token for ingestion API
  cdn_base: string;         // e.g., "https://cdn.sehmat.io/bundles"
  brand?: ISehmatConfig['brand'];
  environment?: ISehmatConfig['environment'];
}

export class SehmatLoader {
  private config: LoaderConfig;
  private watchdog: Watchdog;
  private transport: Transport;
  private iframes = new Map<string, HTMLIFrameElement>();

  constructor(config: LoaderConfig) {
    this.config = config;
    this.watchdog = new Watchdog();
    this.transport = new Transport(config.api_endpoint, config.customer_key);

    // When Watchdog fires, activate Ghost Mode
    this.watchdog.onTimeout((expId, container) => this.ghostMode(expId, container));

    // Listen for messages from experience iframes
    window.addEventListener('message', (e) => this.handleMessage(e));
  }

  // === AUTO-PLACEMENT ===
  // Reads data-position from script tag, injects iframe at that position.
  // Supported: after:#selector, before:#selector, replace:#selector, modal, bottom-right
  autoPlace(expId: string, position?: string): void {
    let container: HTMLElement | null = null;

    if (position === 'modal') {
      container = this.createModal();
    } else if (position === 'bottom-right') {
      container = this.createWidget();
    } else if (position?.startsWith('after:')) {
      const target = document.querySelector(position.replace('after:', ''));
      if (target) {
        container = document.createElement('div');
        target.parentNode?.insertBefore(container, target.nextSibling);
      }
    } else if (position?.startsWith('before:')) {
      const target = document.querySelector(position.replace('before:', ''));
      if (target) {
        container = document.createElement('div');
        target.parentNode?.insertBefore(container, target);
      }
    } else if (position?.startsWith('replace:')) {
      container = document.querySelector(position.replace('replace:', ''));
    }

    if (!container) {
      container = document.createElement('div');
      document.body.appendChild(container);
    }

    this.injectIframe(expId, container);
  }

  // Scan for <ins class="sehmat-unit"> tags (Method 2: explicit HTML placement)
  scan(): void {
    document.querySelectorAll<HTMLElement>('ins.sehmat-unit[data-id]').forEach((el) => {
      const expId = el.getAttribute('data-id');
      if (!expId || this.iframes.has(expId)) return;
      this.injectIframe(expId, el);
    });
  }

  // === IFRAME CREATION ===
  private injectIframe(expId: string, container: HTMLElement): void {
    const iframe = document.createElement('iframe');
    iframe.src = `${this.config.cdn_base}/${expId}/index.html`;
    iframe.style.cssText = 'width:100%;border:none;overflow:hidden;min-height:300px;';
    iframe.setAttribute('loading', 'lazy');        // Don't load offscreen iframes
    iframe.setAttribute('allow', 'autoplay');      // Allow media in experiences
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');  // Sandboxed but functional
    iframe.onerror = () => this.ghostMode(expId, container);

    container.appendChild(iframe);
    this.iframes.set(expId, iframe);
    this.watchdog.start(expId, container);         // Start 3s countdown
  }

  // === MESSAGE HANDLING ===
  private handleMessage(event: MessageEvent): void {
    const msg = event.data as IPostMessage;
    if (!msg || msg.namespace !== MESSAGE_NAMESPACE) return;

    switch (msg.type) {
      case MessageType.SEHMAT_INIT:
        this.handleInit(msg.data as { exp_id: string }, event.source);
        break;
      case MessageType.HEARTBEAT:
        this.watchdog.cancel(msg.data as string);
        break;
      case MessageType.RESIZE:
        this.handleResize(msg.data as IResizeData & { exp_id: string });
        break;
      case MessageType.TELEMETRY:
        this.handleTelemetry(msg.data as ITelemetryEvent);
        break;
    }
  }

  // Experience said "I'm ready" — send it the config
  private handleInit(data: { exp_id: string }, source: MessageEventSource | null): void {
    this.watchdog.cancel(data.exp_id);  // Cancel Watchdog — experience is alive

    const configMsg: IPostMessage<ISehmatConfig> = {
      namespace: MESSAGE_NAMESPACE,
      type: MessageType.SEHMAT_CONFIG,
      data: {
        exp_id: data.exp_id,
        customer_id: this.config.customer_id,
        api_endpoint: this.config.api_endpoint,
        brand: this.config.brand || { primary_color: '#000', logo_url: '', company_name: '' },
        environment: this.config.environment || 'production',
      },
      timestamp: Date.now(),
    };

    if (source && 'postMessage' in source) {
      (source as Window).postMessage(configMsg, '*');
    }
  }

  // Experience wants to resize its iframe
  private handleResize(data: IResizeData & { exp_id: string }): void {
    const iframe = this.iframes.get(data.exp_id);
    if (iframe) iframe.style.height = `${data.height}px`;
  }

  // Experience sent telemetry — enrich with host-page context and forward
  private handleTelemetry(event: ITelemetryEvent): void {
    this.transport.enqueue({
      ...event,
      perf_timing: Math.round(performance.now()),
      visibility_state: document.visibilityState,
    });
  }

  // === GHOST MODE ===
  // Failed experience → silently remove or show fallback. Customer's page stays clean.
  private ghostMode(expId: string, container: HTMLElement): void {
    const fallback = container.getAttribute('data-fallback-src');
    container.innerHTML = '';
    if (fallback) {
      const img = document.createElement('img');
      img.src = fallback;
      img.style.cssText = 'max-width:100%;height:auto;';
      img.alt = 'Interactive experience';
      container.appendChild(img);
    } else {
      container.style.display = 'none';  // Silent hide
    }
    this.iframes.delete(expId);
  }

  // === PLACEMENT HELPERS ===
  private createModal(): HTMLElement {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:99999;';
    const modal = document.createElement('div');
    modal.style.cssText = 'background:#fff;border-radius:12px;overflow:hidden;max-width:600px;width:90%;max-height:80vh;';
    overlay.appendChild(modal);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
    return modal;
  }

  private createWidget(): HTMLElement {
    const widget = document.createElement('div');
    widget.style.cssText = 'position:fixed;bottom:20px;right:20px;width:350px;z-index:99999;border-radius:12px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.15);';
    document.body.appendChild(widget);
    return widget;
  }

  destroy(): void {
    this.watchdog.clearAll();
    this.transport.destroy();
  }
}
```

#### `packages/loader/src/index.ts`
```typescript
import { SehmatLoader, LoaderConfig } from './SehmatLoader.js';

// Self-initializing IIFE entry point.
// When the customer's page loads our script, this runs automatically.
// Reads config from the script tag's data-* attributes.
(function () {
  const script = document.currentScript as HTMLScriptElement | null;
  if (!script) return;

  const config: LoaderConfig = {
    api_endpoint: script.getAttribute('data-api') || 'https://api.sehmat.io',
    customer_id: script.getAttribute('data-customer') || '',
    customer_key: script.getAttribute('data-key') || '',
    cdn_base: script.getAttribute('data-cdn') || 'https://cdn.sehmat.io/bundles',
  };

  const loader = new SehmatLoader(config);

  // Method 1: Auto-placement from script tag data-id + data-position
  const expId = script.getAttribute('data-id');
  const position = script.getAttribute('data-position') || undefined;
  if (expId) {
    const init = () => loader.autoPlace(expId, position);
    document.readyState === 'loading'
      ? document.addEventListener('DOMContentLoaded', init)
      : init();
  }

  // Method 2: Also scan for <ins class="sehmat-unit"> tags
  const scanInit = () => loader.scan();
  document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', scanInit)
    : scanInit();

  // Expose for programmatic access
  (window as any).__sehmat_loader = loader;
})();
```

#### `packages/loader/build.mjs`
```javascript
// esbuild config for Loader SDK.
// Target: single IIFE file, minified, < 10KB gzipped.
import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

await build({
  entryPoints: ['src/index.ts'],
  bundle: true,              // Inline all imports including @sehmat/bridge
  format: 'iife',            // Runs immediately on script load
  minify: true,
  target: 'es2020',          // 96%+ browser coverage
  outfile: 'dist/sehmat-loader.js',
  sourcemap: true,           // Separate .map file, doesn't add to bundle
});

// BUILD SIZE GATE — fail if > 10KB gzipped
const raw = readFileSync('dist/sehmat-loader.js');
const gz = gzipSync(raw);
const sizeKB = (gz.length / 1024).toFixed(2);
console.log(`✅ sehmat-loader.js: ${(raw.length/1024).toFixed(2)} KB raw, ${sizeKB} KB gzipped`);
if (gz.length > 10240) { console.error(`❌ FAILED: Exceeds 10KB gzip limit (${sizeKB} KB)`); process.exit(1); }
```

#### `packages/loader/package.json`
```json
{
  "name": "@sehmat/loader",
  "version": "0.1.0",
  "type": "module",
  "main": "dist/sehmat-loader.js",
  "scripts": { "build": "node build.mjs", "test": "vitest run" },
  "dependencies": { "@sehmat/bridge": "workspace:*" }
}
```

#### `packages/exp-sdk/src/SehmatExperience.ts`
```typescript
import {
  MessageType, EventCategory, ISehmatConfig, ITelemetryEvent,
  IPostMessage, IResizeData, MESSAGE_NAMESPACE, HEARTBEAT_INTERVAL_MS,
} from '@sehmat/bridge';

// Developer-facing SDK for building experiences.
// Usage:
//   import Sehmat from '@sehmat/exp-sdk';
//   await Sehmat.init({ exp_id: 'my-quiz' });
//   Sehmat.track('INTERACTION', 'clicked_start');
//   Sehmat.track('CONVERSION', 'form_submitted', { email: true });
//   Sehmat.resize(450);

class SehmatExperience {
  private config: ISehmatConfig | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private sessionId: string;
  private initialized = false;

  constructor() {
    // Unique session ID per visitor
    this.sessionId = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  // Must be called first. Fires SEHMAT_INIT, waits for SEHMAT_CONFIG, starts heartbeat.
  async init(options?: { exp_id?: string }): Promise<ISehmatConfig> {
    if (this.initialized) return this.config!;

    return new Promise((resolve) => {
      const handler = (event: MessageEvent) => {
        const msg = event.data as IPostMessage<ISehmatConfig>;
        if (msg?.namespace !== MESSAGE_NAMESPACE || msg.type !== MessageType.SEHMAT_CONFIG) return;
        this.config = msg.data;
        this.initialized = true;
        window.removeEventListener('message', handler);
        this.startHeartbeat();
        resolve(this.config);
      };
      window.addEventListener('message', handler);

      // Tell the Loader "I'm alive"
      this.postToParent(MessageType.SEHMAT_INIT, { exp_id: options?.exp_id || '' });
    });
  }

  // Track a user interaction event.
  // category: 'IMPRESSION' | 'INTERACTION' | 'CONVERSION' | 'SYSTEM'
  // action: any string — 'ad_click', 'level_complete', 'discount_redeemed', etc.
  // payload: optional extra data
  track(category: EventCategory | string, action: string, payload: Record<string, unknown> = {}): void {
    if (!this.initialized) {
      console.warn('[Sehmat] Call Sehmat.init() before tracking.');
      return;
    }
    const event: ITelemetryEvent = {
      exp_id: this.config!.exp_id,
      session_id: this.sessionId,
      event_category: category as EventCategory,
      event_action: action,
      payload,
      timestamp: Date.now(),
      perf_timing: Math.round(performance.now()),
      visibility_state: document.visibilityState,
    };
    this.postToParent(MessageType.TELEMETRY, event);
  }

  // Tell the Loader to resize the iframe to fit this content
  resize(height: number): void {
    this.postToParent(MessageType.RESIZE, { exp_id: this.config?.exp_id || '', height } as IResizeData & { exp_id: string });
  }

  // Clean shutdown
  destroy(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.postToParent(MessageType.DESTROY, {});
    this.initialized = false;
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      this.postToParent(MessageType.HEARTBEAT, this.config?.exp_id || '');
    }, HEARTBEAT_INTERVAL_MS);
  }

  private postToParent(type: MessageType, data: unknown): void {
    const msg: IPostMessage = { namespace: MESSAGE_NAMESPACE, type, data, timestamp: Date.now() };
    window.parent.postMessage(msg, '*');  // window.parent = Loader's window (we're in iframe)
  }
}

export default SehmatExperience;
```

#### `packages/exp-sdk/src/index.ts`
```typescript
import SehmatExperience from './SehmatExperience.js';
const Sehmat = new SehmatExperience();
export default Sehmat;
export { SehmatExperience, Sehmat };
export { EventCategory } from '@sehmat/bridge';
```

#### `packages/exp-sdk/build.mjs`
```javascript
import { build } from 'esbuild';
await build({
  entryPoints: ['src/index.ts'],
  bundle: true, format: 'esm', outfile: 'dist/index.js',
  minify: true, target: 'es2020', sourcemap: true,
});
console.log('✅ @sehmat/exp-sdk built');
```

#### `packages/exp-sdk/package.json`
```json
{
  "name": "@sehmat/exp-sdk",
  "version": "0.1.0",
  "type": "module",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "scripts": { "build": "node build.mjs", "test": "vitest run" },
  "dependencies": { "@sehmat/bridge": "workspace:*" }
}
```

---

### Phase 3 Files

#### `middleware/edge/src/middleware.ts`
```typescript
// Edge Function for multi-tenant asset routing.
// Rewrites: /sehmat/acme-quiz-v2/index.js → cdn.sehmat.io/bundles/acme-quiz-v2/index.js
// Adds immutable caching + CORS. Works on Vercel Edge or Cloudflare Workers.

const CDN_ORIGIN = 'https://cdn.sehmat.io';

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/sehmat/')) return fetch(request);

    const assetPath = url.pathname.replace('/sehmat/', '/bundles/');
    const cdnResponse = await fetch(`${CDN_ORIGIN}${assetPath}`, {
      headers: { 'Accept-Encoding': request.headers.get('Accept-Encoding') || 'br, gzip' },
    });

    return new Response(cdnResponse.body, {
      status: cdnResponse.status,
      headers: {
        ...Object.fromEntries(cdnResponse.headers),
        'Cache-Control': 'public, max-age=31536000, immutable',  // 1 year — assets use hash versioning
        'Access-Control-Allow-Origin': url.origin,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
};
```

#### `middleware/edge/package.json`
```json
{
  "name": "@sehmat/edge-middleware",
  "version": "0.1.0",
  "type": "module",
  "main": "src/middleware.ts"
}
```

---

### Phase 4 Files

#### `services/ingest/sql/001_events.sql`
```sql
-- ClickHouse analytics table for all telemetry events.
-- EXTENSIBLE: event_category + event_action are both strings — add new event types
-- without schema migrations. Query new actions: WHERE event_action = 'new_action'

CREATE TABLE IF NOT EXISTS sehmat_events (
  -- Core event data
  event_id          UUID DEFAULT generateUUIDv4(),
  exp_id            String,                          -- Which experience
  customer_id       String,                          -- Which customer
  session_id        String,                          -- Unique per-visitor session
  event_category    LowCardinality(String),          -- IMPRESSION | INTERACTION | CONVERSION | SYSTEM
  event_action      String,                          -- Free-form: ad_click, level_complete, etc.
  payload           String,                          -- JSON string — queryable via JSONExtract
  timestamp         DateTime64(3),                   -- When it happened (ms precision)
  perf_timing_ms    UInt32,                          -- ms since page load
  visibility_state  LowCardinality(String),          -- visible | hidden

  -- GeoIP enrichment (added by Worker)
  country_code      LowCardinality(String),
  region            LowCardinality(String),
  city              String,

  -- Device enrichment (added by Worker)
  device_type       LowCardinality(String),          -- desktop | mobile | tablet
  browser           LowCardinality(String),          -- Chrome | Firefox | Safari
  browser_version   String,
  os                LowCardinality(String),          -- Windows | macOS | Android | iOS

  -- Metadata
  ip_hash           String,                          -- SHA256 of IP (GDPR-safe, not raw IP)
  referrer          String,
  page_url          String,
  ingested_at       DateTime64(3) DEFAULT now64(3)
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)                     -- Monthly partitions for fast time queries
ORDER BY (customer_id, exp_id, timestamp)            -- Optimized for "events for this experience"
TTL timestamp + INTERVAL 13 MONTH;                   -- Auto-delete after 13 months
```

#### `services/ingest/src/config.ts`
```typescript
// Centralized config — reads env vars with sensible defaults for docker-compose dev.
export const config = {
  port: parseInt(process.env.PORT || '3100', 10),
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    streamKey: 'sehmat:events',
    consumerGroup: 'sehmat-workers',
  },
  clickhouse: {
    url: process.env.CLICKHOUSE_URL || 'http://localhost:8123',
    database: process.env.CLICKHOUSE_DB || 'default',
  },
  // MVP: hardcoded keys. Production: check against a database.
  validApiKeys: new Set((process.env.API_KEYS || 'test-key').split(',')),
  corsOrigins: (process.env.CORS_ORIGINS || '*').split(','),
};
```

#### `services/ingest/src/server.ts`
```typescript
// Ingestion API — receives batched events from the Loader SDK.
// Flow: Browser → POST /v1/ingest → Validate token → Push to Redis Stream
// Why Fastify: 2-3x faster than Express, built-in schema validation, TS support.

import Fastify from 'fastify';
import cors from '@fastify/cors';
import Redis from 'ioredis';
import { config } from './config.js';

const app = Fastify({ logger: true });
const redis = new Redis(config.redis.url);

await app.register(cors, { origin: config.corsOrigins, methods: ['POST', 'OPTIONS'] });

app.get('/health', async () => ({ status: 'ok' }));

app.post('/v1/ingest', async (request, reply) => {
  // 1. Validate auth token
  const token = request.headers.authorization?.replace('Bearer ', '');
  if (!token || !config.validApiKeys.has(token)) {
    return reply.status(401).send({ error: 'Invalid API key' });
  }

  // 2. Validate body
  const events = request.body as Array<Record<string, unknown>>;
  if (!Array.isArray(events) || events.length === 0) {
    return reply.status(400).send({ error: 'Body must be a non-empty array of events' });
  }

  // 3. Push to Redis Stream (XADD with auto-generated ID)
  const pipeline = redis.pipeline();
  for (const event of events) {
    pipeline.xadd(config.redis.streamKey, '*',
      'data', JSON.stringify(event),
      'ip', (request.headers['x-forwarded-for'] as string || request.ip || ''),
      'ua', (request.headers['user-agent'] || ''),
      'referer', (request.headers['referer'] || ''),
    );
  }
  await pipeline.exec();

  return reply.status(200).send({ accepted: events.length });
});

await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`🚀 Ingest API on port ${config.port}`);
```

#### `services/ingest/src/worker.ts`
```typescript
// Worker — consumes events from Redis Stream, enriches, writes to ClickHouse.
// Decoupled from API so API stays fast (<50ms) while worker processes at its own pace.
// Consumer Groups ensure at-least-once delivery — if worker crashes, another picks up.

import Redis from 'ioredis';
import { createClient } from '@clickhouse/client';
import { createHash } from 'node:crypto';
import { config } from './config.js';
import geoip from 'geoip-lite';      // Free MaxMind GeoLite2 DB, in-memory lookups
import UAParser from 'ua-parser-js';  // MIT, parses UA strings into structured data

const redis = new Redis(config.redis.url);
const clickhouse = createClient({ url: config.clickhouse.url, database: config.clickhouse.database });

async function ensureGroup(): Promise<void> {
  try {
    await redis.xgroup('CREATE', config.redis.streamKey, config.redis.consumerGroup, '0', 'MKSTREAM');
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) throw err;  // BUSYGROUP = already exists, fine
  }
}

async function processBatch(): Promise<number> {
  // Read up to 100 events, block up to 5s for new ones
  const results = await redis.xreadgroup(
    'GROUP', config.redis.consumerGroup, 'worker-1',
    'COUNT', '100', 'BLOCK', '5000',
    'STREAMS', config.redis.streamKey, '>',
  );
  if (!results || results.length === 0) return 0;

  const rows: Record<string, unknown>[] = [];
  const ackIds: string[] = [];

  for (const [, entries] of results) {
    for (const [id, fields] of entries) {
      ackIds.push(id);

      // Parse Redis fields (stored as flat key-value pairs)
      const fm: Record<string, string> = {};
      for (let i = 0; i < fields.length; i += 2) fm[fields[i]] = fields[i + 1];

      const event = JSON.parse(fm.data || '{}');

      // GeoIP enrichment — turn IP into country/city
      const geo = fm.ip ? geoip.lookup(fm.ip) : null;

      // UA parsing — turn User-Agent string into browser/OS/device
      const ua = new UAParser(fm.ua);

      rows.push({
        exp_id: event.exp_id || '',
        customer_id: event.customer_id || '',
        session_id: event.session_id || '',
        event_category: event.event_category || 'INTERACTION',
        event_action: event.event_action || '',
        payload: JSON.stringify(event.payload || {}),
        timestamp: event.timestamp ? new Date(event.timestamp).toISOString() : new Date().toISOString(),
        perf_timing_ms: event.perf_timing || 0,
        visibility_state: event.visibility_state || 'visible',
        country_code: geo?.country || '',
        region: geo?.region || '',
        city: geo?.city || '',
        device_type: ua.getDevice().type || 'desktop',
        browser: ua.getBrowser().name || '',
        browser_version: ua.getBrowser().version || '',
        os: ua.getOS().name || '',
        ip_hash: fm.ip ? createHash('sha256').update(fm.ip).digest('hex') : '',
        referrer: fm.referer || '',
        page_url: event.page_url || '',
      });
    }
  }

  if (rows.length > 0) {
    await clickhouse.insert({ table: 'sehmat_events', values: rows, format: 'JSONEachRow' });
  }

  // Acknowledge — removes from pending list
  if (ackIds.length > 0) {
    await redis.xack(config.redis.streamKey, config.redis.consumerGroup, ...ackIds);
  }

  return rows.length;
}

async function main(): Promise<void> {
  await ensureGroup();
  console.log('🔧 Worker consuming Redis Stream...');
  while (true) {
    try {
      const n = await processBatch();
      if (n > 0) console.log(`✅ Processed ${n} events`);
    } catch (err) {
      console.error('❌ Worker error:', err);
      await new Promise(r => setTimeout(r, 1000));  // Back off on error
    }
  }
}

main();
```

#### `docker-compose.yml` (root)
```yaml
services:
  ingest-api:
    build: { context: ./services/ingest }
    command: ["node", "dist/server.js"]
    ports: ["3100:3100"]
    environment:
      - PORT=3100
      - REDIS_URL=redis://redis:6379
      - CLICKHOUSE_URL=http://clickhouse:8123
      - API_KEYS=test-key
      - CORS_ORIGINS=*
    depends_on: [redis, clickhouse]

  ingest-worker:
    build: { context: ./services/ingest }
    command: ["node", "dist/worker.js"]
    environment:
      - REDIS_URL=redis://redis:6379
      - CLICKHOUSE_URL=http://clickhouse:8123
    depends_on: [redis, clickhouse]

  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]
    volumes: [redis_data:/data]

  clickhouse:
    image: clickhouse/clickhouse-server:24-alpine
    ports: ["8123:8123", "9000:9000"]
    volumes:
      - clickhouse_data:/var/lib/clickhouse
      - ./services/ingest/sql:/docker-entrypoint-initdb.d
    ulimits: { nofile: { soft: 262144, hard: 262144 } }

volumes:
  redis_data:
  clickhouse_data:
```

#### `services/ingest/Dockerfile`
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json pnpm-lock.yaml* ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package.json ./
USER node
CMD ["node", "dist/server.js"]
```

#### `services/ingest/package.json`
```json
{
  "name": "@sehmat/ingest",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "dev": "tsx watch src/server.ts",
    "dev:worker": "tsx watch src/worker.ts"
  },
  "dependencies": {
    "fastify": "^4.28.0",
    "@fastify/cors": "^9.0.0",
    "ioredis": "^5.4.0",
    "@clickhouse/client": "^1.0.0",
    "geoip-lite": "^1.4.0",
    "ua-parser-js": "^1.0.0"
  },
  "devDependencies": {
    "tsx": "^4.16.0",
    "@types/geoip-lite": "^1.4.0",
    "@types/ua-parser-js": "^0.7.0"
  }
}
```

---

### Phase 5 Files

#### `examples/test-embed.html`
```html
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Sehmat Embed Test</title></head>
<body>
  <h1>Customer Landing Page</h1>
  <div id="hero">Hero section content here</div>

  <!-- ONE LINE — that's all the customer adds: -->
  <script src="../packages/loader/dist/sehmat-loader.js"
          data-api="http://localhost:3100"
          data-customer="test-customer"
          data-key="test-key"
          data-cdn="../examples/sample-quiz"
          data-id="sample-quiz"
          data-position="after:#hero">
  </script>
</body>
</html>
```

#### `examples/sample-quiz/index.html`
```html
<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Sample Quiz</title></head>
<body>
  <h2>Quick Quiz</h2>
  <button id="start">Start Quiz</button>
  <script type="module" src="./main.js"></script>
</body></html>
```

#### `examples/sample-quiz/main.js`
```javascript
import Sehmat from '@sehmat/exp-sdk';

const config = await Sehmat.init({ exp_id: 'sample-quiz' });
console.log('Config received:', config);

Sehmat.resize(400);
Sehmat.track('IMPRESSION', 'screen_viewed', { screen: 'start' });

document.getElementById('start').onclick = () => {
  Sehmat.track('INTERACTION', 'clicked_start', {});
  Sehmat.track('CONVERSION', 'quiz_completed', { score: 85 });
};
```

### Verification Commands
```bash
# Build
pnpm install && pnpm build
# Loader output: "✅ sehmat-loader.js: X.XX KB gzipped" (must be under 10KB)

# Start backend
docker compose up -d

# Health check
curl http://localhost:3100/health
# → {"status":"ok"}

# Send test event
curl -X POST http://localhost:3100/v1/ingest \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer test-key" \
  -d '[{"exp_id":"test","session_id":"s1","event_category":"INTERACTION","event_action":"ad_click","payload":"{\"ad_id\":\"banner-1\"}","timestamp":1740000000000}]'
# → {"accepted":1}

# Verify in ClickHouse (wait ~2s for worker)
docker compose exec clickhouse clickhouse-client --query "SELECT count() FROM sehmat_events"
# → 1

# Open examples/test-embed.html in browser
# Verify: iframe appears after #hero
# Verify: Ghost Mode activates after 3s if experience fails
```
