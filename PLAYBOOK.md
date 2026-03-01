# Sehmat Platform — Production Playbook

---

## 1. Deployment & Production Shipping

### Infrastructure

```mermaid
graph LR
    subgraph "Static Assets"
        A["S3 / R2"] -->|"cdn.sehmat.io"| B["CDN"]
    end
    subgraph "Edge"
        C["Edge Function"] -->|"/sehmat/* → /bundles/*"| B
    end
    subgraph "Backend"
        D["Ingest API"] --> F["Redis"] --> E["Worker"] --> G["ClickHouse"]
    end
```

| Layer | Where | Cost |
|---|---|---|
| Loader + bundles | S3 + CloudFront or R2 + CF | ~$0 at startup |
| Edge middleware | Vercel Edge / CF Workers | Free tier |
| Ingest API + Worker | VPS (Hetzner $5/mo) or Railway | $5–20/mo |
| Redis | Upstash (serverless) | Free → $10/mo |
| ClickHouse | Self-hosted or CH Cloud | Free → $30/mo |

**Deploy commands:**
```bash
pnpm build
aws s3 cp packages/loader/dist/sehmat-loader.js s3://sehmat-cdn/loader.js
aws s3 sync ./dist/ s3://sehmat-cdn/bundles/${ID}/ --cache-control "public, max-age=31536000, immutable"
docker compose up -d   # Backend on VPS
```

| Domain | Target | Purpose |
|---|---|---|
| `cdn.sehmat.io` | CDN | Loader + bundles |
| `api.sehmat.io` | VPS / Railway | Ingestion API |

---

## 2. Authentication Model — API Key vs OAuth2

> [!IMPORTANT]
> **Short answer: A domain-bound API key is the correct approach.** OAuth2 is wrong for client-side analytics ingestion. Here's why, backed by what every major analytics SaaS does.

### How the Industry Does It

| Company | Client-Side Auth | Server-Side Auth | OAuth2? |
|---|---|---|---|
| **Google Analytics (GA4)** | Public Measurement ID (no secret) | Measurement Protocol Secret | ❌ No OAuth for events |
| **Segment** | Public Write Key | Secret Source Key | ❌ No OAuth for events |
| **Mixpanel** | Public Project Token | Secret API Key | ❌ No OAuth for events |
| **Amplitude** | Public API Key | Secret Key | ❌ No OAuth for events |
| **Heap** | Public App ID | — | ❌ No OAuth for events |
| **Hotjar** | Public Site ID | — | ❌ No OAuth for events |

### Why OAuth2 Is Wrong for Event Ingestion

| Problem | Why It Kills You |
|---|---|
| **Token refresh on every page load** | User lands on page → needs valid token → 100ms+ OAuth handshake before ANY tracking fires. Unacceptable latency. |
| **Token expiry drops events** | OAuth tokens expire. During refresh window, events are lost. Analytics must be fire-and-forget. |
| **CORS + redirect complexity** | OAuth flows involve redirects, consent screens, token endpoints. None of that makes sense for a `<script>` tag. |
| **No confidential client** | Browser JS is a public client — you can't store client secrets. OAuth2 public flows (PKCE) are designed for user login, not machine-to-machine telemetry. |

### What OAuth2 IS Used For

OAuth2 is used for the **management plane**, not the **data plane**:

```mermaid
flowchart TB
    subgraph "Data Plane (high volume, public key)"
        A["Browser"] -->|"API Key<br/>(public, domain-bound)"| B["Ingest API<br/>100K+ events/day"]
    end
    subgraph "Management Plane (low volume, OAuth2)"
        C["Dashboard User"] -->|"OAuth2 login<br/>(Google SSO)"| D["Dashboard API<br/>view reports, manage keys"]
    end
```

| Use Case | Auth Method |
|---|---|
| Sending events from browser | Public API key + domain binding |
| Viewing dashboard / reports | OAuth2 / SSO |
| Creating/revoking API keys | OAuth2 / SSO |
| Calling admin APIs | OAuth2 bearer token |

### Sehmat's Security Model (MVP)

```mermaid
flowchart LR
    A["Browser"] -->|"Bearer key_xxx"| B["Ingest API"]
    B --> C{"Origin ∈ allowed?"}
    C -->|No| D["401"]
    C -->|Yes| E{"Rate limit OK?"}
    E -->|No| F["429"]
    E -->|Yes| G{"Payload valid?"}
    G -->|No| H["400"]
    G -->|Yes| I["✅ Redis"]
```

**Four layers — same as Segment/Mixpanel:**

| Layer | What | Implementation |
|---|---|---|
| **Domain-bound key** | Key tied to customer's allowed origins | Check `Origin` header against whitelist |
| **Per-key rate limit** | 500 req/min per key | Redis `INCR` + `EXPIRE` |
| **Per-IP rate limit** | 30 req/min per IP | Prevent single-origin spam |
| **Payload validation** | Schema check + size caps | Max 50 events/batch, 10KB/payload |

---

## 3. Event Schema System (MVP)

### Design Principle

Events use the existing **two-level design** (`category` + `action`), but the MVP defines **canonical action names** so you get consistent analytics out of the box.

### Canonical Event Table

| Event Name | Category | Action String | Required Payload | Fired By |
|---|---|---|---|---|
| **Session Start** | `SYSTEM` | `session_start` | `{ referrer, page_url }` | SDK auto-fires on `init()` |
| **Interaction Start** | `INTERACTION` | `interaction_start` | `{ screen }` | Game dev (on first user action) |
| **Interaction Complete** | `INTERACTION` | `interaction_complete` | `{ screen, duration_ms }` | Game dev (on section complete) |
| **Drop-off Stage** | `SYSTEM` | `dropoff_stage` | `{ last_screen, progress_pct }` | SDK auto-fires on `destroy`/`unload` |
| **Time Spent** | `SYSTEM` | `time_spent` | `{ total_ms, active_ms }` | SDK auto-fires on visibility change / unload |
| **CTA Click** | `CONVERSION` | `cta_click` | `{ cta_id, cta_text, cta_url }` | Game dev (on button click) |
| **Share Event** | `CONVERSION` | `share_event` | `{ platform, content_id }` | Game dev (on share action) |
| **Screen View** | `IMPRESSION` | `screen_viewed` | `{ screen }` | Game dev (on screen transition) |
| **Ad Click** | `INTERACTION` | `ad_click` | `{ ad_id, revenue? }` | Game dev |
| **Form Submit** | `CONVERSION` | `form_submitted` | `{ fields_captured }` | Game dev |

### SDK Auto-Tracked Events

The SDK should fire these automatically — game devs shouldn't need to:

```typescript
// In SehmatExperience.ts — auto-tracked on init()
async init(options) {
  // ... existing handshake ...
  
  // AUTO: session_start
  this.track('SYSTEM', 'session_start', {
    referrer: document.referrer,
    page_url: window.location.href,
  });

  // AUTO: time_spent (fires on unload)
  const startTime = Date.now();
  const sendTimeSpent = () => {
    this.track('SYSTEM', 'time_spent', {
      total_ms: Date.now() - startTime,
      active_ms: this.activeTimeMs,  // tracked via visibilitychange
    });
  };
  window.addEventListener('beforeunload', sendTimeSpent);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') sendTimeSpent();
  });

  // AUTO: dropoff_stage (fires on unload if no conversion tracked)
  window.addEventListener('beforeunload', () => {
    if (!this.hasConversion) {
      this.track('SYSTEM', 'dropoff_stage', {
        last_screen: this.currentScreen,
        progress_pct: this.progressPct,
      });
    }
  });
}
```

### Game Developer Usage

```javascript
import Sehmat from '@sehmat/exp-sdk';

const config = await Sehmat.init({ exp_id: 'acme-quiz-v2' });
// session_start + time tracking already auto-firing ✅

Sehmat.resize(500);
Sehmat.track('IMPRESSION', 'screen_viewed', { screen: 'intro' });

// User starts interacting
startBtn.onclick = () => {
  Sehmat.track('INTERACTION', 'interaction_start', { screen: 'question_1' });
};

// User completes a section
function onSectionDone(section, duration) {
  Sehmat.track('INTERACTION', 'interaction_complete', { 
    screen: section, duration_ms: duration 
  });
}

// CTA click
ctaBtn.onclick = () => {
  Sehmat.track('CONVERSION', 'cta_click', { 
    cta_id: 'get-demo', cta_text: 'Book a Demo', cta_url: 'https://acme.com/demo' 
  });
};

// Share
shareBtn.onclick = () => {
  Sehmat.track('CONVERSION', 'share_event', { 
    platform: 'twitter', content_id: 'quiz-result-85' 
  });
};

// dropoff_stage auto-fires on exit if no conversion ✅
// time_spent auto-fires on exit ✅
```

### ClickHouse Schema (Already Handles This)

The existing schema already stores all canonical events — no migration needed:

```sql
-- Querying canonical events:
SELECT event_action, count() FROM sehmat_events 
WHERE exp_id = 'acme-quiz-v2' 
GROUP BY event_action;

-- Drop-off funnel:
SELECT event_action, uniq(session_id) as users FROM sehmat_events
WHERE exp_id = 'acme-quiz-v2' 
  AND event_action IN ('session_start','interaction_start','interaction_complete','cta_click')
GROUP BY event_action
ORDER BY users DESC;
```

---

## 4. Data Pipeline (Hardened for MVP)

### Architecture

```mermaid
flowchart LR
    A["Browser"] -->|"fetch + keepalive"| B["Ingest API"]
    B -->|"Validate"| C{"Auth + Schema OK?"}
    C -->|No| D["4xx"]
    C -->|Yes| E["Redis Stream"]
    E -->|"Batch of 100"| F["Worker"]
    F -->|"Enrich (GeoIP, UA)"| G["ClickHouse"]
    F -->|"Export"| H["GA4 / Mixpanel / Segment"]
```

### 4.1 — Event Batching (Already Built)

| Setting | Value | Location |
|---|---|---|
| Client batch size | 10 events | `BATCH_SIZE` in `constants.ts` |
| Client flush interval | 2 seconds | `BATCH_FLUSH_INTERVAL_MS` |
| Worker batch read | 100 events | `processBatch()` in `worker.ts` |
| Exit flush | sendBeacon | `transport.ts` visibilitychange handler |

### 4.2 — Retry Logic (Needs Implementation)

**Client-side retry** (in `transport.ts`):
```typescript
private async flush(): Promise<void> {
  const batch = this.queue.splice(0);
  let attempt = 0;
  const maxRetries = 3;
  const backoff = [100, 500, 2000]; // ms

  while (attempt < maxRetries) {
    try {
      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${this.customerKey}` },
        body: JSON.stringify(batch),
        keepalive: true,
      });
      if (res.ok) return; // Success
      if (res.status === 429) {
        // Rate limited — back off and retry
        await new Promise(r => setTimeout(r, backoff[attempt]));
        attempt++;
        continue;
      }
      return; // 4xx client error — don't retry
    } catch {
      attempt++;
      if (attempt < maxRetries) await new Promise(r => setTimeout(r, backoff[attempt]));
    }
  }
  // All retries failed — events are lost (acceptable for analytics)
}
```

**Server-side retry** (in `worker.ts` — already built):
- Redis consumer groups provide at-least-once delivery
- On crash, pending messages are re-read by the next consumer
- `XACK` only after successful ClickHouse insert

### 4.3 — Server-Side Event Validation

```typescript
// services/ingest/src/validator.ts
const VALID_CATEGORIES = new Set(['IMPRESSION', 'INTERACTION', 'CONVERSION', 'SYSTEM']);
const CANONICAL_ACTIONS = new Set([
  'session_start', 'interaction_start', 'interaction_complete',
  'dropoff_stage', 'time_spent', 'cta_click', 'share_event',
  'screen_viewed', 'ad_click', 'form_submitted',
]);

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];  // non-canonical actions get warnings, not rejections
}

export function validateEvent(event: Record<string, unknown>): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!event.exp_id || typeof event.exp_id !== 'string') errors.push('Missing exp_id');
  if (!event.session_id || typeof event.session_id !== 'string') errors.push('Missing session_id');
  if (!event.event_category || !VALID_CATEGORIES.has(event.event_category as string))
    errors.push(`Invalid category: ${event.event_category}`);
  if (!event.event_action || typeof event.event_action !== 'string') errors.push('Missing event_action');
  if (typeof event.timestamp !== 'number') errors.push('Missing timestamp');

  // Warn on non-canonical actions (still accept them — extensibility is key)
  if (event.event_action && !CANONICAL_ACTIONS.has(event.event_action as string))
    warnings.push(`Non-canonical action: ${event.event_action}`);

  // Payload size check
  const payloadStr = JSON.stringify(event.payload || {});
  if (payloadStr.length > 10_000) errors.push('Payload exceeds 10KB');

  return { valid: errors.length === 0, errors, warnings };
}
```

---

## 5. Export Integrations

### Architecture

The Worker already processes every event. Exports are **fanout destinations** — each event gets written to ClickHouse AND forwarded to configured integrations.

```mermaid
flowchart LR
    A["Worker processes event"] --> B["ClickHouse (primary)"]
    A --> C["GA4 (Measurement Protocol)"]
    A --> D["Mixpanel (Import API)"]
    A --> E["Segment (Track API)"]
    A -->|"Scheduled"| F["CSV (S3 dump)"]
```

### 5.1 — Export Implementation

```typescript
// services/ingest/src/exporters/index.ts
export interface Exporter {
  name: string;
  send(events: EnrichedEvent[]): Promise<void>;
}

// Per-customer export config (stored alongside API keys)
interface ExportConfig {
  ga4?: { measurement_id: string; api_secret: string };
  mixpanel?: { project_token: string };
  segment?: { write_key: string };
  csv?: { s3_bucket: string; prefix: string };
}
```

### 5.2 — GA4

```typescript
// services/ingest/src/exporters/ga4.ts
export class GA4Exporter implements Exporter {
  name = 'ga4';
  async send(events: EnrichedEvent[]): Promise<void> {
    // GA4 Measurement Protocol: POST to /mp/collect
    const url = `https://www.google-analytics.com/mp/collect?measurement_id=${this.config.measurement_id}&api_secret=${this.config.api_secret}`;
    
    for (const event of events) {
      await fetch(url, {
        method: 'POST',
        body: JSON.stringify({
          client_id: event.session_id,
          events: [{
            name: event.event_action,  // e.g. "cta_click"
            params: {
              category: event.event_category,
              exp_id: event.exp_id,
              ...event.payload,
            },
          }],
        }),
      });
    }
  }
}
```

### 5.3 — Mixpanel

```typescript
// services/ingest/src/exporters/mixpanel.ts
export class MixpanelExporter implements Exporter {
  name = 'mixpanel';
  async send(events: EnrichedEvent[]): Promise<void> {
    // Mixpanel Import API: POST /import
    const batch = events.map(e => ({
      event: e.event_action,
      properties: {
        distinct_id: e.session_id,
        time: Math.floor(e.timestamp / 1000),
        $insert_id: e.event_id,
        category: e.event_category,
        exp_id: e.exp_id,
        ...e.payload,
      },
    }));
    await fetch('https://api.mixpanel.com/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Basic ${btoa(this.config.project_token + ':')}` },
      body: JSON.stringify(batch),
    });
  }
}
```

### 5.4 — Segment

```typescript
// services/ingest/src/exporters/segment.ts
export class SegmentExporter implements Exporter {
  name = 'segment';
  async send(events: EnrichedEvent[]): Promise<void> {
    // Segment HTTP Track API
    const batch = events.map(e => ({
      type: 'track',
      anonymousId: e.session_id,
      event: e.event_action,
      properties: { category: e.event_category, exp_id: e.exp_id, ...e.payload },
      timestamp: new Date(e.timestamp).toISOString(),
    }));
    await fetch('https://api.segment.io/v1/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Basic ${btoa(this.config.write_key + ':')}` },
      body: JSON.stringify({ batch }),
    });
  }
}
```

### 5.5 — CSV Export

```typescript
// services/ingest/src/exporters/csv.ts
// Scheduled job — runs daily via cron or manual trigger
export async function exportCSV(customerId: string, dateRange: { from: string; to: string }): Promise<string> {
  const rows = await clickhouse.query({
    query: `SELECT * FROM sehmat_events WHERE customer_id = {customer_id:String} AND timestamp BETWEEN {from:DateTime} AND {to:DateTime}`,
    query_params: { customer_id: customerId, ...dateRange },
    format: 'CSVWithNames',
  });
  // Write to S3 or return as download URL
  const key = `exports/${customerId}/${dateRange.from}_${dateRange.to}.csv`;
  await s3.putObject({ Bucket: bucket, Key: key, Body: rows });
  return getSignedUrl(key);
}
```

---

## 6. Dashboard Metrics (MVP)

### Core Metrics

| Metric | Definition | ClickHouse Query |
|---|---|---|
| **Engagement Rate** | Sessions with ≥1 interaction / total sessions | `uniq(session_id WHERE action='interaction_start') / uniq(session_id WHERE action='session_start')` |
| **Completion Rate** | Sessions with `interaction_complete` / sessions with `interaction_start` | `uniq(session_id, 'interaction_complete') / uniq(session_id, 'interaction_start')` |
| **Avg Time Spent** | Average of `time_spent.total_ms` | `avg(JSONExtractInt(payload, 'total_ms')) WHERE action='time_spent'` |
| **Drop-off Funnel** | Users at each stage | See funnel query below |
| **CTA Conversion** | CTA clicks / total sessions | `uniq(session_id, 'cta_click') / uniq(session_id, 'session_start')` |

### Funnel Query

```sql
-- Drop-off funnel for an experience
SELECT 
  stage,
  users,
  round(users / first_value(users) OVER (ORDER BY stage_order) * 100, 1) as pct
FROM (
  SELECT 
    event_action as stage,
    uniq(session_id) as users,
    CASE event_action 
      WHEN 'session_start' THEN 1
      WHEN 'interaction_start' THEN 2
      WHEN 'interaction_complete' THEN 3
      WHEN 'cta_click' THEN 4
    END as stage_order
  FROM sehmat_events
  WHERE exp_id = 'acme-quiz-v2'
    AND event_action IN ('session_start','interaction_start','interaction_complete','cta_click')
  GROUP BY event_action
)
ORDER BY stage_order;
```

**Result:**
```
┌─stage──────────────┬─users─┬─pct──┐
│ session_start      │  1000 │ 100  │
│ interaction_start  │   720 │  72  │
│ interaction_complete│  480 │  48  │
│ cta_click          │   150 │  15  │
└────────────────────┴───────┴──────┘
```

### Dashboard Implementation Options

| Option | Effort | Recommendation |
|---|---|---|
| **Metabase** (open-source, connect to ClickHouse) | 1 day setup | ✅ MVP — free, beautiful, SQL-based |
| **Grafana** (with ClickHouse plugin) | 1 day setup | Good for real-time, less for funnels |
| **Custom Next.js dashboard** | 1–2 weeks | Post-MVP — full control |

> [!TIP]
> For MVP, deploy **Metabase** (Docker one-liner) connected to ClickHouse. Create 5 saved questions for the core metrics above, share the dashboard URL with customers. Build a custom dashboard later.

```bash
# MVP dashboard — 1 command
docker run -d -p 3000:3000 --name metabase metabase/metabase
# Then: connect to ClickHouse, create the 5 queries above as saved questions
```

---

## 7. Platform Plugins

All plugins output the same `<script>` tag:

```mermaid
flowchart TB
    A["WordPress"] & B["Shopify"] & C["Webflow"] & D["GTM"] & E["Vanilla JS"]
    --> F["&lt;script src='loader.js' data-key data-id data-position&gt;"]
    --> G["Loader → iframe → exp-sdk"]
```

| Platform | Type | Effort | Priority |
|---|---|---|---|
| Vanilla JS | Script tag | ✅ Done | — |
| GTM | Custom HTML Template | ~2 hrs | Week 1 |
| WordPress | Plugin (shortcode + Gutenberg) | ~2 days | Week 2–3 |
| Shopify | Theme App Extension | ~3 days | Week 3–4 |
| Webflow | Embed / Designer App | ~2 days | Month 2 |

---

## 8. Forward-Looking Roadmap

### Immediate (Now → 2 weeks)
- [x] Monorepo + bridge + loader + exp-sdk + middleware + pipeline
- [ ] **Security hardening** — domain-bound keys, rate limiting, validation
- [ ] **Canonical event schema** — auto-track `session_start`, `time_spent`, `dropoff_stage`
- [ ] E2E verification + first customer deploy

### Short-Term (2–6 weeks)
| Item | Priority |
|---|---|
| GTM template | 🔴 P0 |
| Production deploy (CDN + API) | 🔴 P0 |
| Metabase dashboard (5 core metrics) | 🔴 P0 |
| WordPress plugin | 🟡 P1 |
| Shopify app | 🟡 P1 |
| GA4 + Segment export | 🟡 P1 |
| Deploy CLI | 🟡 P1 |

### Mid-Term (2–4 months)
| Item | Priority |
|---|---|
| Custom dashboard (Next.js) | 🟡 P1 |
| A/B testing framework | 🟡 P1 |
| Mixpanel + CSV export | 🟢 P2 |
| Webflow app | 🟢 P2 |
| Experience template gallery | 🟢 P2 |

### Long-Term (6–12 months)
| Item | Priority |
|---|---|
| Self-serve platform + marketplace | 🟡 P1 |
| Real-time analytics | 🟢 P2 |
| Revenue attribution | 🟢 P2 |
| Mobile SDK | 🟢 P2 |

---

## 9. Experience SDK Reference

### Quick Start
```javascript
import Sehmat from '@sehmat/exp-sdk';
const config = await Sehmat.init({ exp_id: 'my-game' });
Sehmat.resize(450);
Sehmat.track('IMPRESSION', 'screen_viewed', { screen: 'intro' });
```

### API

| Method | Signature | Description |
|---|---|---|
| `init()` | `async init(opts?: { exp_id?: string }): Promise<ISehmatConfig>` | Handshake with Loader. **Must be first.** |
| `track()` | `track(category, action, payload?)` | Fire telemetry event |
| `resize()` | `resize(height: number)` | Set iframe height (px) |
| `destroy()` | `destroy()` | Clean shutdown |

### `ISehmatConfig` (returned by init)
```typescript
{ exp_id, customer_id, api_endpoint, brand: { primary_color, logo_url, company_name }, environment }
```

### Event Categories
| Category | Use | Examples |
|---|---|---|
| `IMPRESSION` | User saw something | `screen_viewed` |
| `INTERACTION` | User did something | `interaction_start`, `interaction_complete`, `ad_click` |
| `CONVERSION` | User completed a goal | `cta_click`, `share_event`, `form_submitted` |
| `SYSTEM` | Auto-tracked / internal | `session_start`, `time_spent`, `dropoff_stage` |

### Lifecycle
```javascript
const config = await Sehmat.init({ exp_id: 'x' });  // session_start auto-fires
Sehmat.resize(500);
Sehmat.track('IMPRESSION', 'screen_viewed', { screen: 'intro' });
Sehmat.track('INTERACTION', 'interaction_start', { screen: 'q1' });
Sehmat.track('INTERACTION', 'interaction_complete', { screen: 'q1', duration_ms: 5000 });
Sehmat.track('CONVERSION', 'cta_click', { cta_id: 'demo', cta_text: 'Book Demo' });
// time_spent + dropoff_stage auto-fire on exit
```

---

## 10. Registry & Publishing

`data-id` maps 1:1 to S3 folder:

```
data-id="acme-quiz-v2" → cdn.sehmat.io/bundles/acme-quiz-v2/index.html
```

```bash
# Publish
aws s3 sync ./dist/ s3://sehmat-cdn/bundles/${ID}/ --cache-control "public, max-age=31536000, immutable" --delete

# Update (new version)
aws s3 sync ./dist/ s3://sehmat-cdn/bundles/acme-quiz-v3/ --delete
```
