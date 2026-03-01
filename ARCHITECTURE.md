# Sehmat Platform — Architecture Overview

## What is Sehmat?

Sehmat is an **infrastructure layer** (not a game studio) that lets companies deploy interactive experiences (mini-games, quizzes, simulations) on their own websites with **zero engineering effort**. The company gets a single `<script>` tag — paste it in, and the experience appears.

**Why it matters for customers:**
- **Conversion Efficiency** — turns passive landing page visitors into active leads
- **Behavioral Data** — shows how users interact with complex products before they convert

**Current stage:** Services Phase (we build the experiences AND provide the infrastructure). This validates demand before building a self-serve platform.

---

## Core Design Decision: iframe-First

Every Sehmat experience runs inside an **iframe**, not Shadow DOM. Here's why:

| Concern | iframe | Shadow DOM |
|---|---|---|
| **JS crash isolation** | ✅ Experience crash cannot affect host page | ❌ Crash kills the entire page |
| **Style isolation** | ✅ Complete — nothing leaks in or out | ⚠️ Inherited CSS properties leak through |
| **CSP compatibility** | ✅ Bypasses host page's Content Security Policy | ❌ Blocked by strict CSP |
| **Developer experience** | ✅ Build a normal HTML page | ❌ Must understand Shadow DOM APIs |
| **Industry precedent** | ✅ YouTube, Typeform, Stripe, Intercom all use iframes | Rarely used for embedded apps |
| **Auto-sizing** | ⚠️ Needs postMessage height reporting (~10 lines) | ✅ Flows with host page |

**Verdict:** iframe is the safer, simpler, battle-tested choice. We optimize for **customer trust** (their page never breaks) and **developer speed** (build normal HTML pages).

---

## Customer Integration Methods

### Method 1: Single Script Tag ⭐ Default
The customer adds **one line** to their page. That's it.

```html
<script src="https://cdn.sehmat.io/loader.js"
        data-key="abc123"
        data-id="acme-quiz-v2"
        data-position="after:#hero-section">
</script>
```

The Loader reads `data-position` (a CSS selector) and auto-injects the iframe after that element.

**Supported positions:**
- `after:#hero-section` — inject after a specific element
- `before:.pricing` — inject before an element
- `replace:#placeholder` — replace an element entirely
- `modal` — floating overlay triggered by timer/scroll
- `bottom-right` — fixed-position widget (like a chat bubble)
- *(omitted)* — appends to `<body>`

### Method 2: HTML Tag (Power Users)
For customers who want explicit control over placement:

```html
<script src="https://cdn.sehmat.io/loader.js" data-key="abc123"></script>
<ins class="sehmat-unit" data-id="acme-quiz-v2"></ins>
```

### Method 3: Google Tag Manager (Zero-Code)
Marketing teams paste our script into GTM as a Custom HTML Tag. No developer involvement. Zero code for us to build — just documentation.

---

## System Architecture

```mermaid
graph TB
    subgraph "Customer's Website"
        A["&lt;script src='sehmat-loader.js'&gt;"]
        A --> B["SehmatLoader"]
        B -->|"Creates sized iframe"| C["iframe → cdn.sehmat.io/bundles/xyz/index.html"]
        C -->|"postMessage: SEHMAT_INIT"| B
        B -->|"postMessage: SEHMAT_CONFIG"| C
        C -->|"postMessage: HEARTBEAT (1s)"| B
        C -->|"postMessage: TELEMETRY"| B
        C -->|"postMessage: RESIZE {height}"| B
    end

    subgraph "Sehmat Edge"
        D["Edge Middleware"]
        E["CDN / S3"]
        D -->|"Proxies /sehmat/*"| E
    end

    subgraph "Sehmat Backend"
        B -->|"fetch(keepalive) / sendBeacon"| F["Ingestion API (Fastify)"]
        F -->|"Push to stream"| G["Redis Stream"]
        G -->|"Consumer group"| H["Worker"]
        H -->|"GeoIP + UA enrich"| I["ClickHouse"]
    end

    E -->|"Serves experience HTML/JS"| C
```

## Handshake Protocol

```mermaid
sequenceDiagram
    participant Page as Customer's Page
    participant Loader as SehmatLoader
    participant WD as Watchdog (3s timer)
    participant Frame as iframe (Experience)
    participant API as Ingestion API

    Page->>Loader: Script loads, reads data-* attributes
    Loader->>Loader: Auto-placement (find/create container)
    Loader->>Frame: Create iframe → cdn.sehmat.io/bundles/{id}/index.html
    Loader->>WD: Start 3000ms timer

    alt Experience loads successfully
        Frame->>Loader: postMessage(SEHMAT_INIT)
        Loader->>WD: Cancel timer
        Loader->>Frame: postMessage(SEHMAT_CONFIG)
        Frame->>Loader: postMessage(RESIZE, {height: 450})
        Loader->>Loader: Resize iframe to 450px
        loop Every 1000ms
            Frame->>Loader: postMessage(HEARTBEAT)
        end
        Frame->>Loader: postMessage(TELEMETRY, {category, action, payload})
        Loader->>API: fetch(/v1/ingest, keepalive:true)
    else Experience fails to load
        WD->>Loader: Timeout after 3000ms
        Loader->>Page: Ghost Mode (hide iframe or show fallback)
    end

    Page->>Loader: User leaves (visibilitychange)
    Loader->>API: navigator.sendBeacon (exit event)
```

## Data Pipeline

```mermaid
flowchart LR
    A["Browser Event"] -->|"fetch + keepalive"| B["Ingestion API<br/>(Fastify)"]
    B -->|"Validate token"| C{"Valid?"}
    C -->|"Yes"| D["Redis Stream"]
    C -->|"No"| E["401/429"]
    D -->|"Batch of 100"| F["Worker"]
    F -->|"geoip-lite"| G["GeoIP"]
    F -->|"ua-parser-js"| H["Device"]
    G --> I["ClickHouse"]
    H --> I
```

---

## Dependency Audit — All Open Source / Free Tier

| Dependency | License | Cost |
|---|---|---|
| Node.js | MIT | Free |
| TypeScript | Apache 2.0 | Free |
| pnpm | MIT | Free |
| esbuild | MIT | Free |
| Fastify | MIT | Free |
| Vitest | MIT | Free |
| ClickHouse | Apache 2.0 | Free (self-hosted) |
| Redis 8+ | AGPLv3 | Free (self-hosted) |
| geoip-lite | Apache 2.0 | Free (MaxMind GeoLite2, free account) |
| ua-parser-js | MIT | Free |
| @clickhouse/client | Apache 2.0 | Free |
| ioredis | MIT | Free |
| Docker | Apache 2.0 | Free |

✅ **Every dependency is open-source or free-tier. Zero licensing costs.**

---

## Directory Structure

```
SehmatPlatform/
├── package.json                  # Root monorepo config
├── pnpm-workspace.yaml           # Workspace packages
├── tsconfig.base.json            # Shared TS settings
├── docker-compose.yml            # Local dev stack
├── ARCHITECTURE.md               # This file
├── IMPLEMENTATION_PLAN.md        # Phased build plan
│
├── packages/
│   ├── bridge/                   # @sehmat/bridge — shared types & constants
│   │   └── src/
│   │       ├── types.ts
│   │       └── constants.ts
│   │
│   ├── loader/                   # @sehmat/loader — embed SDK (<10KB gzip)
│   │   └── src/
│   │       ├── SehmatLoader.ts   # Auto-placement, iframe creation, handshake
│   │       ├── watchdog.ts       # 3s timeout → Ghost Mode
│   │       ├── transport.ts      # sendBeacon + fetch batching
│   │       └── index.ts          # IIFE self-init entry point
│   │
│   └── exp-sdk/                  # @sehmat/exp-sdk — experience developer SDK
│       └── src/
│           ├── SehmatExperience.ts  # init(), track(), heartbeat, resize
│           └── index.ts
│
├── middleware/
│   └── edge/                     # Multi-tenant asset routing
│       └── src/middleware.ts
│
├── services/
│   └── ingest/                   # Ingestion pipeline
│       ├── src/
│       │   ├── server.ts         # Fastify API
│       │   ├── worker.ts         # Redis → ClickHouse
│       │   └── config.ts
│       ├── sql/001_events.sql    # ClickHouse DDL
│       └── Dockerfile
│
└── examples/
    ├── test-embed.html           # Single-script-tag embed demo
    └── sample-quiz/              # Sample experience (normal HTML page)
        ├── index.html
        └── main.js
```
