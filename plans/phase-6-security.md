# Phase 6: Security Hardening

> **Context:** Read `plans/MASTER_PLAN.md` for full system context.
> **Depends on:** Phases 1–4 (bridge, loader, ingest API must exist)
> **Estimated effort:** 4–6 hours
> **Priority:** 🔴 P0 — Must complete before any customer deployment

## Goal

Replace the current insecure defaults (hardcoded `test-key`, `CORS_ORIGINS=*`, no rate limiting, no payload validation) with production-grade auth that matches industry standards (Segment, Mixpanel, GA4 model).

## Current Gaps

| Surface | Current | Target |
|---|---|---|
| API key storage | Hardcoded `API_KEYS` env var | Per-customer keys with domain binding |
| CORS | `*` | Per-customer origin whitelist |
| Rate limiting | None | 500 req/min per key, 30 req/min per IP |
| Payload validation | None | Schema check, batch cap, size cap |

## Files to Create/Modify

---

### Step 1: Add Constants to Bridge

**File: `packages/bridge/src/constants.ts`**

Add these constants at the end of the existing file:

```typescript
// === SECURITY CONSTANTS ===
export const MAX_BATCH_SIZE = 50;
export const MAX_PAYLOAD_BYTES = 10_000; // 10KB per event payload
export const RATE_LIMIT_PER_KEY = 500;   // requests per minute
export const RATE_LIMIT_PER_IP = 30;     // requests per minute
export const RATE_LIMIT_WINDOW_SEC = 60;
```

**Verification:** `pnpm --filter @sehmat/bridge build` succeeds.

---

### Step 2: Create Auth Module

**File: `services/ingest/src/auth.ts` [NEW]**

```typescript
// Domain-bound API key validation.
// Each customer key is tied to a list of allowed origins.
// The key itself is public (in the customer's HTML) — security comes from
// origin binding + rate limiting, same as Segment/Mixpanel/GA4.

export interface CustomerKey {
  key: string;
  customer_id: string;
  allowed_origins: string[];  // e.g. ["https://acme.com", "https://www.acme.com"]
  rate_limit: number;         // overridable per-key rate limit (req/min)
  active: boolean;
}

// MVP: in-memory map loaded from env/JSON.
// Production: move to Postgres/Turso with caching.
const keys = new Map<string, CustomerKey>();

export function loadKeys(envKeys: string): void {
  // Format: key1:customer_id1:origin1,origin2|key2:customer_id2:origin3
  // For MVP simplicity, also accept the old format (just comma-separated keys)
  if (!envKeys.includes(':')) {
    // Legacy format: simple comma-separated keys (dev mode)
    for (const k of envKeys.split(',')) {
      keys.set(k.trim(), {
        key: k.trim(),
        customer_id: 'dev',
        allowed_origins: ['*'],
        rate_limit: 500,
        active: true,
      });
    }
    return;
  }

  for (const entry of envKeys.split('|')) {
    const [key, customer_id, originsStr] = entry.split(':');
    if (!key || !customer_id) continue;
    const allowed_origins = originsStr ? originsStr.split(',') : ['*'];
    keys.set(key.trim(), {
      key: key.trim(),
      customer_id: customer_id.trim(),
      allowed_origins,
      rate_limit: 500,
      active: true,
    });
  }
}

export function validateApiKey(token: string, origin: string | undefined): CustomerKey | null {
  const entry = keys.get(token);
  if (!entry || !entry.active) return null;

  // If allowed_origins includes '*', accept any origin (dev mode)
  if (entry.allowed_origins.includes('*')) return entry;

  // Check origin against whitelist
  if (!origin) return null;
  const matches = entry.allowed_origins.some(o => origin.startsWith(o));
  return matches ? entry : null;
}

export function getCustomerKeys(): Map<string, CustomerKey> {
  return keys;
}
```

**Verification:** Create a simple test:
```bash
# In services/ingest, run:
npx tsx -e "
import { loadKeys, validateApiKey } from './src/auth.js';
loadKeys('key_acme:acme-corp:https://acme.com,https://www.acme.com');
console.log(validateApiKey('key_acme', 'https://acme.com'));   // → CustomerKey object
console.log(validateApiKey('key_acme', 'https://evil.com'));   // → null
console.log(validateApiKey('bad-key', 'https://acme.com'));    // → null
"
```

---

### Step 3: Create Rate Limiter

**File: `services/ingest/src/rate-limiter.ts` [NEW]**

```typescript
import Redis from 'ioredis';

// Sliding-window rate limiter using Redis INCR + EXPIRE.
// Two scopes: per-API-key (customer-level) and per-IP (abuse prevention).

export class RateLimiter {
  constructor(private redis: Redis) {}

  // Returns true if within limit, false if exceeded
  async check(scope: string, key: string, limit: number, windowSec: number = 60): Promise<boolean> {
    const redisKey = `rl:${scope}:${key}`;
    const count = await this.redis.incr(redisKey);
    if (count === 1) {
      await this.redis.expire(redisKey, windowSec);
    }
    return count <= limit;
  }

  async checkKey(apiKey: string, limit: number): Promise<boolean> {
    return this.check('key', apiKey, limit);
  }

  async checkIp(ip: string, limit: number = 30): Promise<boolean> {
    return this.check('ip', ip, limit);
  }
}
```

**Verification:** Same approach — test with rapid Redis INCR calls.

---

### Step 4: Create Payload Validator

**File: `services/ingest/src/validator.ts` [NEW]**

```typescript
import { MAX_BATCH_SIZE, MAX_PAYLOAD_BYTES } from '@sehmat/bridge';

const VALID_CATEGORIES = new Set(['IMPRESSION', 'INTERACTION', 'CONVERSION', 'SYSTEM']);

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateBatch(events: unknown): ValidationResult {
  if (!Array.isArray(events)) {
    return { valid: false, errors: ['Body must be an array'] };
  }
  if (events.length === 0) {
    return { valid: false, errors: ['Array must not be empty'] };
  }
  if (events.length > MAX_BATCH_SIZE) {
    return { valid: false, errors: [`Max ${MAX_BATCH_SIZE} events per batch`] };
  }
  return { valid: true, errors: [] };
}

export function validateEvent(event: Record<string, unknown>): ValidationResult {
  const errors: string[] = [];

  if (!event.exp_id || typeof event.exp_id !== 'string')
    errors.push('Missing or invalid exp_id');
  if (!event.session_id || typeof event.session_id !== 'string')
    errors.push('Missing or invalid session_id');
  if (!event.event_category || !VALID_CATEGORIES.has(event.event_category as string))
    errors.push(`Invalid category: ${event.event_category}. Must be one of: ${[...VALID_CATEGORIES].join(', ')}`);
  if (!event.event_action || typeof event.event_action !== 'string')
    errors.push('Missing or invalid event_action');
  if (typeof event.timestamp !== 'number')
    errors.push('Missing or invalid timestamp (must be number)');

  // Payload size check — truncate if too large instead of rejecting
  if (event.payload) {
    const payloadStr = JSON.stringify(event.payload);
    if (payloadStr.length > MAX_PAYLOAD_BYTES) {
      event.payload = { _truncated: true, _original_size: payloadStr.length };
    }
  }

  return { valid: errors.length === 0, errors };
}
```

---

### Step 5: Modify Server to Wire Everything Together

**File: `services/ingest/src/server.ts` [MODIFY]**

Replace the entire file with the secured version:

```typescript
import Fastify from 'fastify';
import cors from '@fastify/cors';
import Redis from 'ioredis';
import { config } from './config.js';
import { loadKeys, validateApiKey } from './auth.js';
import { RateLimiter } from './rate-limiter.js';
import { validateBatch, validateEvent } from './validator.js';
import { RATE_LIMIT_PER_KEY, RATE_LIMIT_PER_IP } from '@sehmat/bridge';

const app = Fastify({ logger: true });
const redis = new Redis(config.redis.url);
const rateLimiter = new RateLimiter(redis);

// Load customer keys from config
loadKeys(process.env.API_KEYS || 'test-key');

// CORS — dynamic per-customer origin checking
await app.register(cors, {
  origin: (origin, cb) => {
    // Allow non-browser requests (curl, server-to-server)
    if (!origin) return cb(null, true);
    // In production, check against registered origins
    // For now, accept and let auth layer do the real check
    cb(null, true);
  },
  methods: ['POST', 'OPTIONS'],
});

app.get('/health', async () => ({ status: 'ok' }));

app.post('/v1/ingest', async (request, reply) => {
  // 1. Extract auth token
  const token = request.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return reply.status(401).send({ error: 'Missing Authorization header' });
  }

  // 2. Validate API key + origin
  const origin = request.headers.origin as string | undefined;
  const customer = validateApiKey(token, origin);
  if (!customer) {
    return reply.status(401).send({ error: 'Invalid API key or unauthorized origin' });
  }

  // 3. Rate limit — per-key
  const keyAllowed = await rateLimiter.checkKey(token, customer.rate_limit || RATE_LIMIT_PER_KEY);
  if (!keyAllowed) {
    return reply.status(429).send({ error: 'Rate limit exceeded (per-key)', retry_after_sec: 60 });
  }

  // 4. Rate limit — per-IP
  const clientIp = (request.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || request.ip || 'unknown';
  const ipAllowed = await rateLimiter.checkIp(clientIp, RATE_LIMIT_PER_IP);
  if (!ipAllowed) {
    return reply.status(429).send({ error: 'Rate limit exceeded (per-IP)', retry_after_sec: 60 });
  }

  // 5. Validate batch structure
  const batchResult = validateBatch(request.body);
  if (!batchResult.valid) {
    return reply.status(400).send({ error: batchResult.errors.join('; ') });
  }

  const events = request.body as Record<string, unknown>[];

  // 6. Validate each event
  for (let i = 0; i < events.length; i++) {
    const eventResult = validateEvent(events[i]);
    if (!eventResult.valid) {
      return reply.status(400).send({ error: `Event[${i}]: ${eventResult.errors.join('; ')}` });
    }
  }

  // 7. Push validated events to Redis Stream
  const pipeline = redis.pipeline();
  for (const event of events) {
    pipeline.xadd(config.redis.streamKey, '*',
      'data', JSON.stringify({ ...event, customer_id: customer.customer_id }),
      'ip', clientIp,
      'ua', (request.headers['user-agent'] || ''),
      'referer', (request.headers['referer'] || ''),
    );
  }
  await pipeline.exec();

  return reply.status(200).send({ accepted: events.length });
});

await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`🚀 Ingest API on port ${config.port} (secured)`);
```

---

### Step 6: Update Config

**File: `services/ingest/src/config.ts` [MODIFY]**

```typescript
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
  corsOrigins: (process.env.CORS_ORIGINS || '*').split(','),
};
// Note: API_KEYS is now handled by auth.ts loadKeys()
```

---

## Verification

```bash
# 1. Build bridge + ingest
pnpm --filter @sehmat/bridge build
pnpm --filter @sehmat/ingest build

# 2. Start backend
docker compose up -d

# 3. Valid key, valid origin → 200
curl -X POST http://localhost:3100/v1/ingest \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer test-key" \
  -d '[{"exp_id":"test","session_id":"s1","event_category":"INTERACTION","event_action":"test","payload":{},"timestamp":1740000000000}]'
# → {"accepted":1}

# 4. Bad key → 401
curl -X POST http://localhost:3100/v1/ingest \
  -H "Authorization: Bearer wrong-key" \
  -H "Content-Type: application/json" \
  -d '[{"exp_id":"test","session_id":"s1","event_category":"INTERACTION","event_action":"test","payload":{},"timestamp":1740000000000}]'
# → {"error":"Invalid API key or unauthorized origin"}

# 5. No auth → 401
curl -X POST http://localhost:3100/v1/ingest \
  -H "Content-Type: application/json" \
  -d '[{"exp_id":"test"}]'
# → {"error":"Missing Authorization header"}

# 6. Bad payload → 400
curl -X POST http://localhost:3100/v1/ingest \
  -H "Authorization: Bearer test-key" \
  -H "Content-Type: application/json" \
  -d '[{"bad":"data"}]'
# → {"error":"Event[0]: Missing or invalid exp_id; ..."}

# 7. Rate limit → 429 (send 35+ requests quickly)
for i in $(seq 1 35); do echo -n "$i: "; curl -s -o /dev/null -w "%{http_code}" \
  -X POST http://localhost:3100/v1/ingest \
  -H "Authorization: Bearer test-key" \
  -H "Content-Type: application/json" \
  -d '[{"exp_id":"test","session_id":"s","event_category":"INTERACTION","event_action":"t","payload":{},"timestamp":1740000000000}]'; echo; done
# → 200s then 429s after limit hit
```

## Done Criteria

- [ ] `services/ingest/src/auth.ts` created with domain-bound key validation
- [ ] `services/ingest/src/rate-limiter.ts` created with per-key and per-IP limits
- [ ] `services/ingest/src/validator.ts` created with batch + event schema validation
- [ ] `services/ingest/src/server.ts` updated to wire auth → rate limit → validate → accept
- [ ] `packages/bridge/src/constants.ts` updated with security constants
- [ ] Bad key returns 401, bad payload returns 400, rate exceeded returns 429
- [ ] Valid requests still return 200 and events appear in ClickHouse
