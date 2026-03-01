# Sehmat Platform — Master Implementation Plan (Phases 6–11)

> **For agents:** Read this file first for full context, then read the specific `plans/phase-N.md` for step-by-step instructions.
> **Depends on:** Phases 1–5 (monorepo, bridge, loader, exp-sdk, middleware, ingestion pipeline, examples) — all complete.

---

## What Exists (Phases 1–5 — Complete)

| Phase | What Was Built | Status |
|---|---|---|
| 1 | pnpm monorepo + `@sehmat/bridge` (types, constants) | ✅ Done |
| 2 | `@sehmat/loader` (embed SDK <10KB) + `@sehmat/exp-sdk` (experience SDK) | ✅ Done |
| 3 | Edge middleware (multi-tenant asset routing) | ✅ Done |
| 4 | Ingestion API (Fastify) + Worker (Redis→ClickHouse) + Docker Compose | ✅ Done |
| 5 | Examples + end-to-end verification | ✅ Done |

## What We Build Next (Phases 6–11)

| Phase | What | Depends On | Effort | Can Parallel? |
|---|---|---|---|---|
| **6** | Security hardening (auth, rate limiting, validation) | Phases 1–4 | 4–6 hrs | Start first |
| **7** | Canonical event schema + auto-tracking in exp-sdk | Phases 1–2 | 3–4 hrs | After Phase 6 |
| **8** | Pipeline hardening (retry logic, server validation) | Phases 2, 4, 7 | 3–4 hrs | After Phase 7 |
| **9** | Export integrations (GA4, Mixpanel, Segment, CSV) | Phases 4, 7 | 4–6 hrs | After Phase 7 |
| **10** | Analytics dashboard (Metabase MVP + custom queries) | Phases 4, 7, 9 | 3–4 hrs | After Phase 7 |
| **11a** | GTM Custom Template | Phase 6 | 2–3 hrs | After Phase 6 |
| **11b** | WordPress Plugin | Phase 6 | 8–10 hrs | After Phase 6 |
| **11c** | Shopify Theme App Extension | Phase 6 | 10–12 hrs | After Phase 6 |
| **11d** | Webflow Integration | Phase 6 | 2–3 hrs | After Phase 6 |

### Dependency Graph

```mermaid
graph TB
    P1["✅ Phase 1-5<br/>(Foundation)"] --> P6["Phase 6<br/>Security"]
    P6 --> P7["Phase 7<br/>Event Schema"]
    P7 --> P8["Phase 8<br/>Pipeline Hardening"]
    P7 --> P9["Phase 9<br/>Export Integrations"]
    P7 --> P10["Phase 10<br/>Dashboard"]
    P6 --> P11["Phase 11<br/>Platform Plugins"]
    P9 --> P10

    style P6 fill:#ff6b6b,color:#fff
    style P7 fill:#ffa94d,color:#fff
    style P8 fill:#ffd43b
    style P9 fill:#69db7c
    style P10 fill:#4dabf7,color:#fff
    style P11 fill:#b197fc
```

**Critical path:** Phase 6 → Phase 7 → Phase 8 (must be serial)
**Parallel after Phase 7:** Phases 8, 9, 10 can run simultaneously
**Parallel after Phase 6:** Phase 11 is independent after security

---

## Architecture After All Phases

```mermaid
graph TB
    subgraph "Customer Integrations"
        WP["WordPress Plugin"]
        SH["Shopify App"]
        WF["Webflow Embed"]
        GTM["GTM Template"]
        JS["Vanilla JS"]
    end

    subgraph "Client Layer"
        WP & SH & WF & GTM & JS --> LOADER["@sehmat/loader<br/>(script tag)"]
        LOADER -->|"iframe"| SDK["@sehmat/exp-sdk<br/>(in experience)"]
        SDK -->|"auto-tracks"| AUTO["session_start<br/>time_spent<br/>dropoff_stage"]
    end

    subgraph "Edge"
        EDGE["Edge Middleware"]
        CDN["CDN / S3"]
        EDGE --> CDN
    end

    subgraph "Backend"
        LOADER -->|"fetch + auth"| API["Ingest API<br/>(rate limited)"]
        API -->|"validated"| REDIS["Redis Stream"]
        REDIS --> WORKER["Worker"]
        WORKER --> CH["ClickHouse"]
        WORKER --> GA4["GA4 Export"]
        WORKER --> MIX["Mixpanel Export"]
        WORKER --> SEG["Segment Export"]
        WORKER -->|"scheduled"| CSV["CSV / S3"]
    end

    subgraph "Dashboard"
        CH --> META["Metabase<br/>(MVP)"]
        CH --> DASH["Custom Dashboard<br/>(future)"]
    end

    CDN --> SDK
```

---

## Key Files Modified/Created Per Phase

### Phase 6 — Security
```
packages/bridge/src/constants.ts        ← add RATE_LIMIT_*, MAX_BATCH_SIZE constants
services/ingest/src/auth.ts             ← NEW: domain-bound key validation
services/ingest/src/rate-limiter.ts     ← NEW: Redis sliding-window limiter
services/ingest/src/validator.ts        ← NEW: payload schema validation
services/ingest/src/server.ts           ← MODIFY: wire auth + rate limit + validation
services/ingest/src/config.ts           ← MODIFY: add customer key config
```

### Phase 7 — Event Schema
```
packages/bridge/src/types.ts            ← add canonical action enum, auto-track types
packages/bridge/src/constants.ts        ← add CANONICAL_ACTIONS set
packages/exp-sdk/src/SehmatExperience.ts ← MODIFY: add auto-tracking (session, time, dropoff)
packages/exp-sdk/src/auto-track.ts      ← NEW: auto-tracking module
packages/exp-sdk/src/index.ts           ← MODIFY: re-export new types
```

### Phase 8 — Pipeline Hardening
```
packages/loader/src/transport.ts        ← MODIFY: add retry with exponential backoff
services/ingest/src/validator.ts        ← MODIFY: add canonical action validation
services/ingest/src/server.ts           ← MODIFY: integrate validation middleware
```

### Phase 9 — Export Integrations
```
services/ingest/src/exporters/index.ts  ← NEW: exporter interface + registry
services/ingest/src/exporters/ga4.ts    ← NEW: GA4 Measurement Protocol
services/ingest/src/exporters/mixpanel.ts ← NEW: Mixpanel Import API
services/ingest/src/exporters/segment.ts ← NEW: Segment Track API
services/ingest/src/exporters/csv.ts    ← NEW: CSV to S3
services/ingest/src/worker.ts           ← MODIFY: fanout to exporters
services/ingest/src/config.ts           ← MODIFY: add export config
```

### Phase 10 — Dashboard
```
docker-compose.yml                      ← MODIFY: add Metabase service
services/dashboard/queries/             ← NEW: saved ClickHouse queries
services/dashboard/setup.md             ← NEW: Metabase setup instructions
```

### Phase 11 — Platform Plugins
```
plugins/gtm/template.tpl               ← NEW: GTM Custom Template
plugins/wordpress/sehmat.php            ← NEW: WP plugin entry
plugins/wordpress/admin/settings.php    ← NEW: WP settings page
plugins/shopify/extensions/             ← NEW: Theme App Extension
plugins/webflow/embed-snippet.html      ← NEW: Webflow embed code
```

---

## Auth Model (For Agent Reference)

**Client-side event ingestion uses public API keys (not OAuth2).** This is the industry standard — GA4, Segment, Mixpanel, Amplitude, and Heap all do this. OAuth2 is used only for the management plane (dashboard login/admin APIs).

**Four-layer protection:**
1. **Domain-bound API key** — key is tied to allowed origins
2. **Per-key rate limit** — 500 req/min via Redis
3. **Per-IP rate limit** — 30 req/min
4. **Payload validation** — schema check + 50 events/batch cap + 10KB/payload cap

---

## Canonical Event Schema (For Agent Reference)

| Auto-Tracked (by SDK) | Manual (by game dev) |
|---|---|
| `session_start` | `interaction_start` |
| `time_spent` | `interaction_complete` |
| `dropoff_stage` | `cta_click` |
| | `share_event` |
| | `screen_viewed` |
| | `ad_click` |
| | `form_submitted` |

Events fit into the existing `category` + `action` system — no schema migration needed.

---

## Verification After All Phases

```bash
# 1. Build
pnpm install && pnpm build

# 2. Start backend
docker compose up -d

# 3. Verify auth rejects bad keys
curl -X POST http://localhost:3100/v1/ingest \
  -H "Authorization: Bearer wrong-key" \
  -d '[{"exp_id":"test"}]'
# → 401

# 4. Verify rate limiting
for i in $(seq 1 40); do curl -s -o /dev/null -w "%{http_code}\n" \
  -X POST http://localhost:3100/v1/ingest \
  -H "Authorization: Bearer test-key" \
  -H "Content-Type: application/json" \
  -d '[{"exp_id":"test","session_id":"s","event_category":"INTERACTION","event_action":"test","payload":"{}","timestamp":1740000000000}]'; done
# → should see 429 after limit

# 5. Verify auto-tracked events in ClickHouse
docker compose exec clickhouse clickhouse-client \
  --query "SELECT event_action, count() FROM sehmat_events GROUP BY event_action"
# → session_start, time_spent, dropoff_stage should appear

# 6. Verify exports
# Check GA4 Realtime, Mixpanel Live View, Segment Debugger

# 7. Verify dashboard
# Open Metabase at http://localhost:3000 — 5 core metric dashboards

# 8. Test WordPress plugin
# Install on local WP, add [sehmat id="sample-quiz"], verify iframe appears
```
