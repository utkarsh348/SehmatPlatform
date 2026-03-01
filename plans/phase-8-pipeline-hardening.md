# Phase 8: Pipeline Hardening

> **Context:** Read `plans/MASTER_PLAN.md` for full system context.
> **Depends on:** Phase 7 (event schema), Phase 4 (pipeline exists), Phase 2 (loader transport)
> **Estimated effort:** 3–4 hours

## Goal

Harden the data pipeline with **client-side retry logic** (exponential backoff on failures/429s) and **server-side canonical event validation** (aware of the Phase 7 schema).

## Files to Create/Modify

---

### Step 1: Add Retry Logic to Loader Transport

**File: `packages/loader/src/transport.ts` [MODIFY]**

Replace the `flush()` method with retry-aware version:

```typescript
import { ITelemetryEvent, BATCH_SIZE, BATCH_FLUSH_INTERVAL_MS, INGEST_PATH } from '@sehmat/bridge';

export class Transport {
    private queue: ITelemetryEvent[] = [];
    private flushTimer: ReturnType<typeof setTimeout> | null = null;
    private endpoint: string;
    private customerKey: string;
    private backoffMs = 0;  // current backoff delay
    private readonly MAX_BACKOFF_MS = 30_000;  // 30s max
    private readonly BACKOFF_MULTIPLIER = 2;
    private readonly INITIAL_BACKOFF_MS = 500;
    private readonly MAX_RETRIES = 3;

    constructor(apiEndpoint: string, customerKey: string) {
        this.endpoint = apiEndpoint.replace(/\/$/, '') + INGEST_PATH;
        this.customerKey = customerKey;

        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') this.flushBeacon();
            });
        }
    }

    enqueue(event: ITelemetryEvent): void {
        this.queue.push(event);
        if (this.queue.length >= BATCH_SIZE) {
            this.flush();
        } else if (!this.flushTimer) {
            this.flushTimer = setTimeout(() => this.flush(), BATCH_FLUSH_INTERVAL_MS);
        }
    }

    // Retry-aware flush with exponential backoff
    private async flush(): Promise<void> {
        if (this.flushTimer) { clearTimeout(this.flushTimer); this.flushTimer = null; }
        if (this.queue.length === 0) return;

        // If we're in backoff, delay the flush
        if (this.backoffMs > 0) {
            this.flushTimer = setTimeout(() => {
                this.backoffMs = 0;
                this.flush();
            }, this.backoffMs);
            return;
        }

        const batch = this.queue.splice(0);
        let lastError: unknown = null;

        for (let attempt = 0; attempt < this.MAX_RETRIES; attempt++) {
            try {
                const res = await fetch(this.endpoint, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${this.customerKey}`,
                    },
                    body: JSON.stringify(batch),
                    keepalive: true,
                });

                if (res.ok) {
                    // Success — reset backoff
                    this.backoffMs = 0;
                    return;
                }

                if (res.status === 429) {
                    // Rate limited — exponential backoff
                    const retryAfter = parseInt(res.headers.get('Retry-After') || '0', 10);
                    this.backoffMs = Math.min(
                        retryAfter * 1000 || this.INITIAL_BACKOFF_MS * Math.pow(this.BACKOFF_MULTIPLIER, attempt),
                        this.MAX_BACKOFF_MS
                    );
                    // Put events back for next flush
                    this.queue.unshift(...batch);
                    this.flushTimer = setTimeout(() => {
                        this.backoffMs = 0;
                        this.flush();
                    }, this.backoffMs);
                    return;
                }

                if (res.status >= 400 && res.status < 500) {
                    // Client error (bad payload, bad auth) — don't retry
                    console.warn(`[Sehmat] Ingest rejected: ${res.status}`);
                    return;
                }

                // Server error (5xx) — retry
                lastError = new Error(`HTTP ${res.status}`);
            } catch (err) {
                lastError = err;
            }

            // Wait before retry
            if (attempt < this.MAX_RETRIES - 1) {
                await new Promise(r => setTimeout(r, this.INITIAL_BACKOFF_MS * Math.pow(this.BACKOFF_MULTIPLIER, attempt)));
            }
        }

        // All retries exhausted — drop events (acceptable for analytics)
        console.warn('[Sehmat] Failed to send events after retries:', lastError);
    }

    private flushBeacon(): void {
        if (this.queue.length === 0) return;
        const batch = this.queue.splice(0);
        navigator.sendBeacon(this.endpoint,
            new Blob([JSON.stringify({ events: batch, token: this.customerKey })], { type: 'application/json' })
        );
    }

    destroy(): void {
        if (this.flushTimer) clearTimeout(this.flushTimer);
        this.flushBeacon();
    }
}
```

---

### Step 2: Add Server-Side Canonical Action Validation

**File: `services/ingest/src/validator.ts` [MODIFY]**

Add canonical action awareness to the existing validator (created in Phase 6):

```typescript
import { MAX_BATCH_SIZE, MAX_PAYLOAD_BYTES, CanonicalAction } from '@sehmat/bridge';

const VALID_CATEGORIES = new Set(['IMPRESSION', 'INTERACTION', 'CONVERSION', 'SYSTEM']);
const CANONICAL_ACTIONS = new Set(Object.values(CanonicalAction));

// Payload shape requirements for canonical actions
const REQUIRED_PAYLOAD_FIELDS: Record<string, string[]> = {
  [CanonicalAction.SESSION_START]: ['referrer', 'page_url'],
  [CanonicalAction.TIME_SPENT]: ['total_ms', 'active_ms'],
  [CanonicalAction.DROPOFF_STAGE]: ['last_screen', 'progress_pct'],
  [CanonicalAction.CTA_CLICK]: ['cta_id', 'cta_text'],
  [CanonicalAction.SHARE_EVENT]: ['platform'],
  [CanonicalAction.SCREEN_VIEWED]: ['screen'],
  [CanonicalAction.INTERACTION_START]: ['screen'],
  [CanonicalAction.INTERACTION_COMPLETE]: ['screen', 'duration_ms'],
  [CanonicalAction.AD_CLICK]: ['ad_id'],
};

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateBatch(events: unknown): ValidationResult {
  const errors: string[] = [];
  if (!Array.isArray(events)) return { valid: false, errors: ['Body must be an array'], warnings: [] };
  if (events.length === 0) return { valid: false, errors: ['Array must not be empty'], warnings: [] };
  if (events.length > MAX_BATCH_SIZE) return { valid: false, errors: [`Max ${MAX_BATCH_SIZE} events per batch`], warnings: [] };
  return { valid: true, errors: [], warnings: [] };
}

export function validateEvent(event: Record<string, unknown>): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Required fields
  if (!event.exp_id || typeof event.exp_id !== 'string') errors.push('Missing exp_id');
  if (!event.session_id || typeof event.session_id !== 'string') errors.push('Missing session_id');
  if (!event.event_category || !VALID_CATEGORIES.has(event.event_category as string))
    errors.push(`Invalid category: ${event.event_category}`);
  if (!event.event_action || typeof event.event_action !== 'string') errors.push('Missing event_action');
  if (typeof event.timestamp !== 'number') errors.push('Missing timestamp');

  // Canonical action payload validation
  const action = event.event_action as string;
  if (CANONICAL_ACTIONS.has(action)) {
    const required = REQUIRED_PAYLOAD_FIELDS[action];
    if (required) {
      const payload = (event.payload || {}) as Record<string, unknown>;
      for (const field of required) {
        if (payload[field] === undefined || payload[field] === null) {
          warnings.push(`Canonical action '${action}' missing recommended payload field: ${field}`);
        }
      }
    }
  } else {
    // Non-canonical action — still allowed, just warn for logging
    warnings.push(`Custom action: ${action}`);
  }

  // Payload size check
  if (event.payload) {
    const payloadStr = JSON.stringify(event.payload);
    if (payloadStr.length > MAX_PAYLOAD_BYTES) {
      event.payload = { _truncated: true, _original_size: payloadStr.length };
      warnings.push('Payload truncated (exceeded 10KB)');
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}
```

---

### Step 3: Add Rate-Limit Retry Header in Server Response

**File: `services/ingest/src/server.ts` [MODIFY]**

Update the 429 responses to include `Retry-After` header:

```typescript
// In the rate limit checks, change:
if (!keyAllowed) {
  reply.header('Retry-After', '60');
  return reply.status(429).send({ error: 'Rate limit exceeded (per-key)', retry_after_sec: 60 });
}
if (!ipAllowed) {
  reply.header('Retry-After', '60');
  return reply.status(429).send({ error: 'Rate limit exceeded (per-IP)', retry_after_sec: 60 });
}
```

---

## Verification

```bash
# 1. Build
pnpm --filter @sehmat/bridge build
pnpm --filter @sehmat/loader build
pnpm --filter @sehmat/ingest build

# 2. Test client-side retry (in browser console via test-embed.html)
# Temporarily set API_KEYS to empty → all requests fail → loader should retry 3x then stop

# 3. Test rate limiting backoff
# Trigger 429 by sending 35+ rapid requests
# Observe: client backs off, then resumes sending after backoff period

# 4. Test canonical action validation
curl -X POST http://localhost:3100/v1/ingest \
  -H "Authorization: Bearer test-key" \
  -H "Content-Type: application/json" \
  -d '[{"exp_id":"test","session_id":"s1","event_category":"CONVERSION","event_action":"cta_click","payload":{},"timestamp":1740000000000}]'
# → 200 accepted, but server logs should show warning: "missing payload field: cta_id"
```

## Done Criteria

- [ ] `transport.ts` updated with exponential backoff retry (3 attempts, 500ms→1s→2s)
- [ ] 429 responses trigger client-side backoff with respect to `Retry-After` header
- [ ] 4xx errors (bad auth, bad payload) do NOT retry
- [ ] 5xx errors retry up to 3 times
- [ ] Server returns `Retry-After` header on 429
- [ ] `validator.ts` validates canonical action payloads (warns on missing fields)
- [ ] Non-canonical actions are accepted with a warning (extensibility preserved)
- [ ] Both loader and ingest build successfully
