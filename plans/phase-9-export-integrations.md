# Phase 9: Export Integrations

> **Context:** Read `plans/MASTER_PLAN.md` for full system context.
> **Depends on:** Phase 4 (worker exists), Phase 7 (canonical events defined)
> **Estimated effort:** 4–6 hours
> **Can parallel with:** Phases 8, 10

## Goal

Add **fanout export** from the Worker so every event written to ClickHouse is also forwarded to the customer's configured analytics tools: **GA4**, **Mixpanel**, **Segment**, and **CSV/S3**.

## Architecture

```mermaid
flowchart LR
    W["Worker"] --> CH["ClickHouse (primary)"]
    W --> EX{"Exporter<br/>Registry"}
    EX --> GA["GA4"]
    EX --> MX["Mixpanel"]
    EX --> SG["Segment"]
    EX -->|"scheduled"| CSV["CSV → S3"]
```

The Worker already processes each event batch. Exports are **non-blocking side effects** — a failed export should NOT prevent ClickHouse writes.

## Files to Create/Modify

---

### Step 1: Create Exporter Interface

**File: `services/ingest/src/exporters/index.ts` [NEW]**

```typescript
// Exporter interface — each integration implements this.
// Exports are best-effort: failures are logged but don't block the pipeline.

export interface EnrichedEvent {
  event_id: string;
  exp_id: string;
  customer_id: string;
  session_id: string;
  event_category: string;
  event_action: string;
  payload: Record<string, unknown>;
  timestamp: number;
  country_code: string;
  device_type: string;
  browser: string;
  os: string;
}

export interface Exporter {
  name: string;
  send(events: EnrichedEvent[]): Promise<void>;
}

// Per-customer export configuration
export interface ExportConfig {
  ga4?: { measurement_id: string; api_secret: string };
  mixpanel?: { project_token: string; api_secret: string };
  segment?: { write_key: string };
  csv?: { enabled: boolean };
}

// Registry of active exporters per customer
const customerExporters = new Map<string, Exporter[]>();

export function registerExporters(customerId: string, config: ExportConfig, exporterFactory: (cfg: ExportConfig) => Exporter[]): void {
  customerExporters.set(customerId, exporterFactory(config));
}

export async function fanoutExport(customerId: string, events: EnrichedEvent[]): Promise<void> {
  const exporters = customerExporters.get(customerId);
  if (!exporters || exporters.length === 0) return;

  // Fire all exports in parallel, catch individual failures
  const results = await Promise.allSettled(
    exporters.map(exp => exp.send(events))
  );

  for (let i = 0; i < results.length; i++) {
    if (results[i].status === 'rejected') {
      console.error(`[Export] ${exporters[i].name} failed for ${customerId}:`, (results[i] as PromiseRejectedResult).reason);
    }
  }
}
```

---

### Step 2: GA4 Exporter

**File: `services/ingest/src/exporters/ga4.ts` [NEW]**

```typescript
import { Exporter, EnrichedEvent } from './index.js';

// GA4 Measurement Protocol
// Docs: https://developers.google.com/analytics/devguides/collection/protocol/ga4
// Rate limit: no hard limit for server-side, but batch to reduce calls

export class GA4Exporter implements Exporter {
  name = 'ga4';
  private url: string;

  constructor(private measurementId: string, private apiSecret: string) {
    this.url = `https://www.google-analytics.com/mp/collect?measurement_id=${measurementId}&api_secret=${apiSecret}`;
  }

  async send(events: EnrichedEvent[]): Promise<void> {
    // GA4 allows up to 25 events per request
    const chunks = this.chunk(events, 25);

    for (const chunk of chunks) {
      const body = {
        client_id: chunk[0].session_id,  // Use session as client_id
        events: chunk.map(e => ({
          name: e.event_action, // e.g. "cta_click", "session_start"
          params: {
            engagement_time_msec: '1',
            event_category: e.event_category,
            exp_id: e.exp_id,
            session_id: e.session_id,
            ...this.flattenPayload(e.payload),
          },
        })),
      };

      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        throw new Error(`GA4 MP returned ${res.status}`);
      }
    }
  }

  private flattenPayload(payload: Record<string, unknown>): Record<string, string> {
    // GA4 event params must be string/number, flatten nested objects
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(payload)) {
      flat[k] = typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
    return flat;
  }

  private chunk<T>(arr: T[], size: number): T[][] {
    const result: T[][] = [];
    for (let i = 0; i < arr.length; i += size) result.push(arr.slice(i, i + size));
    return result;
  }
}
```

---

### Step 3: Mixpanel Exporter

**File: `services/ingest/src/exporters/mixpanel.ts` [NEW]**

```typescript
import { Exporter, EnrichedEvent } from './index.js';

// Mixpanel Import API (server-side, no rate limit for import)
// Docs: https://developer.mixpanel.com/reference/import-events

export class MixpanelExporter implements Exporter {
  name = 'mixpanel';

  constructor(private projectToken: string, private apiSecret: string) {}

  async send(events: EnrichedEvent[]): Promise<void> {
    const batch = events.map(e => ({
      event: e.event_action,
      properties: {
        token: this.projectToken,
        distinct_id: e.session_id,
        time: Math.floor(e.timestamp / 1000),
        $insert_id: e.event_id,
        $browser: e.browser,
        $os: e.os,
        $device: e.device_type,
        $country_code: e.country_code,
        category: e.event_category,
        exp_id: e.exp_id,
        customer_id: e.customer_id,
        ...e.payload,
      },
    }));

    const auth = Buffer.from(this.apiSecret + ':').toString('base64');
    const res = await fetch('https://api.mixpanel.com/import?project_id=' + this.projectToken, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Basic ${auth}`,
      },
      body: JSON.stringify(batch),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Mixpanel returned ${res.status}: ${text}`);
    }
  }
}
```

---

### Step 4: Segment Exporter

**File: `services/ingest/src/exporters/segment.ts` [NEW]**

```typescript
import { Exporter, EnrichedEvent } from './index.js';

// Segment HTTP Tracking API (server-side)
// Docs: https://segment.com/docs/connections/sources/catalog/libraries/server/http-api/

export class SegmentExporter implements Exporter {
  name = 'segment';

  constructor(private writeKey: string) {}

  async send(events: EnrichedEvent[]): Promise<void> {
    const batch = events.map(e => ({
      type: 'track' as const,
      anonymousId: e.session_id,
      event: e.event_action,
      properties: {
        category: e.event_category,
        exp_id: e.exp_id,
        customer_id: e.customer_id,
        ...e.payload,
      },
      context: {
        device: { type: e.device_type },
        os: { name: e.os },
        locale: e.country_code,
        userAgent: e.browser,
      },
      timestamp: new Date(e.timestamp).toISOString(),
    }));

    const auth = Buffer.from(this.writeKey + ':').toString('base64');
    const res = await fetch('https://api.segment.io/v1/batch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Basic ${auth}`,
      },
      body: JSON.stringify({ batch }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Segment returned ${res.status}: ${text}`);
    }
  }
}
```

---

### Step 5: CSV Exporter

**File: `services/ingest/src/exporters/csv.ts` [NEW]**

```typescript
import { createClient } from '@clickhouse/client';
import { writeFileSync } from 'node:fs';
import { config } from '../config.js';

// CSV export — scheduled (daily/weekly) or on-demand
// Queries ClickHouse directly and outputs CSV

const clickhouse = createClient({
  url: config.clickhouse.url,
  database: config.clickhouse.database,
});

export async function exportCSV(
  customerId: string,
  from: string,  // ISO date: "2026-01-01"
  to: string     // ISO date: "2026-02-01"
): Promise<string> {
  const query = `
    SELECT
      event_id, exp_id, customer_id, session_id,
      event_category, event_action, payload,
      timestamp, country_code, device_type, browser, os
    FROM sehmat_events
    WHERE customer_id = {customer_id:String}
      AND timestamp >= {from:String}
      AND timestamp < {to:String}
    ORDER BY timestamp
    FORMAT CSVWithNames
  `;

  const result = await clickhouse.query({
    query,
    query_params: { customer_id: customerId, from, to },
    format: 'CSVWithNames',
  });

  const csv = await result.text();
  const filename = `/tmp/export_${customerId}_${from}_${to}.csv`;
  writeFileSync(filename, csv);
  console.log(`📁 CSV exported: ${filename} (${csv.split('\n').length - 1} rows)`);
  return filename;
}
```

---

### Step 6: Wire Exporters into Worker

**File: `services/ingest/src/worker.ts` [MODIFY]**

Add export fanout after ClickHouse insert. Key changes:

```typescript
// Add at top of worker.ts:
import { fanoutExport, EnrichedEvent } from './exporters/index.js';

// Inside processBatch(), after the ClickHouse insert:
if (rows.length > 0) {
    await clickhouse.insert({ table: 'sehmat_events', values: rows, format: 'JSONEachRow' });

    // Fanout to configured exporters (non-blocking)
    // Group events by customer_id for per-customer export
    const byCustomer = new Map<string, EnrichedEvent[]>();
    for (const row of rows as EnrichedEvent[]) {
      const list = byCustomer.get(row.customer_id) || [];
      list.push(row);
      byCustomer.set(row.customer_id, list);
    }
    for (const [customerId, events] of byCustomer) {
      fanoutExport(customerId, events).catch(err =>
        console.error(`[Export] Fanout error for ${customerId}:`, err)
      );
    }
}
```

---

### Step 7: Add Export Config to Config

**File: `services/ingest/src/config.ts` [MODIFY]**

```typescript
// Add to config object:
exports: {
  // Per-customer export configs loaded from env/JSON
  // Format: JSON string of { customerId: ExportConfig }
  configs: JSON.parse(process.env.EXPORT_CONFIGS || '{}'),
},
```

---

## Verification

```bash
# 1. Build
pnpm --filter @sehmat/ingest build

# 2. Test without exports configured (should work normally)
curl -X POST http://localhost:3100/v1/ingest \
  -H "Authorization: Bearer test-key" \
  -H "Content-Type: application/json" \
  -d '[{"exp_id":"test","session_id":"s1","event_category":"INTERACTION","event_action":"cta_click","payload":{"cta_id":"demo"},"timestamp":1740000000000}]'
# → {"accepted":1}, event in ClickHouse, no export errors

# 3. Test CSV export
npx tsx -e "
import { exportCSV } from './src/exporters/csv.js';
const file = await exportCSV('test', '2026-01-01', '2026-12-31');
console.log('Exported to:', file);
"

# 4. Test GA4 (with GA4 debug endpoint)
# Set EXPORT_CONFIGS='{"test":{"ga4":{"measurement_id":"G-XXX","api_secret":"xxx"}}}'
# Send events → check GA4 Realtime report

# 5. Test Segment (with Segment Debugger)
# Set EXPORT_CONFIGS with Segment write_key → check Segment debugger
```

## Done Criteria

- [ ] `services/ingest/src/exporters/index.ts` — interface + registry + fanout
- [ ] `services/ingest/src/exporters/ga4.ts` — GA4 Measurement Protocol
- [ ] `services/ingest/src/exporters/mixpanel.ts` — Mixpanel Import API
- [ ] `services/ingest/src/exporters/segment.ts` — Segment Track API
- [ ] `services/ingest/src/exporters/csv.ts` — ClickHouse → CSV file
- [ ] `worker.ts` calls `fanoutExport()` after ClickHouse insert
- [ ] Failed exports don't block ClickHouse writes
- [ ] CSV export produces valid file with headers
- [ ] Ingest service builds and runs without errors
