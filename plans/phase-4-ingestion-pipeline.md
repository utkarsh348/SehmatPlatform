# Phase 4: Ingestion Pipeline (API + Worker + ClickHouse)

> **Context:** Read `IMPLEMENTATION_PLAN.md` for full code of every file.
> **Depends on:** Phase 1 (`@sehmat/bridge` for shared types)
> **Estimated effort:** 2-3 hours

## Goal

Build the server-side analytics pipeline:
1. **Ingestion API** (Fastify) — receives batched events from the Loader, validates auth, pushes to Redis Stream
2. **Worker** — consumes from Redis Stream, enriches with GeoIP + User-Agent, writes to ClickHouse
3. **ClickHouse schema** — the analytics table where all enriched events land
4. **Docker Compose** — runs the entire backend locally

## Architecture

```
Browser → POST /v1/ingest → Fastify API → Redis Stream → Worker → ClickHouse
```

**Why decoupled?** The API must respond in <50ms (browser is waiting). GeoIP lookups + ClickHouse writes take longer. Redis Stream decouples them — API stays fast, worker processes at its own pace.

## Files to Create

### ClickHouse Schema: `services/ingest/sql/001_events.sql`

Key design decisions:
- `event_category LowCardinality(String)` — NOT an Enum. New categories appear without migration.
- `event_action String` — completely free-form. New actions appear without any changes.
- `payload String` — JSON, queryable via `JSONExtractString(payload, 'key')`.
- `PARTITION BY toYYYYMM(timestamp)` — ClickHouse skips irrelevant months in time queries.
- `ORDER BY (customer_id, exp_id, timestamp)` — optimized for "show me events for this experience."
- `ip_hash` instead of raw IP — SHA-256 for GDPR compliance. Can count uniques, can't identify people.
- `TTL 13 MONTH` — auto-delete after annual contract + 1 month buffer.

### API Server: `services/ingest/src/server.ts`

Fastify endpoints:
- `GET /health` — returns `{ status: 'ok' }`
- `POST /v1/ingest` — validates `Authorization: Bearer <key>`, accepts `ITelemetryEvent[]`, pushes each to Redis Stream via `XADD` pipeline

Each Redis entry stores: `data` (JSON event), `ip` (from x-forwarded-for), `ua` (User-Agent), `referer`.

### Worker: `services/ingest/src/worker.ts`

Continuous loop:
1. `XREADGROUP` — reads up to 100 events from stream, blocks 5s for new ones
2. For each event:
   - Parse the JSON `data` field
   - `geoip.lookup(ip)` → country, region, city
   - `new UAParser(ua)` → browser, OS, device type
   - `createHash('sha256').update(ip)` → ip_hash
3. Batch INSERT into ClickHouse via `@clickhouse/client`
4. `XACK` — acknowledge processed events

**Dependencies (all free):**
- `geoip-lite` (Apache 2.0) — loads MaxMind GeoLite2 DB into memory (~60MB), instant lookups
- `ua-parser-js` (MIT) — parses UA strings into structured data
- `@clickhouse/client` (Apache 2.0) — official ClickHouse Node.js driver
- `ioredis` (MIT) — Redis client with pipeline + stream support

### Config: `services/ingest/src/config.ts`

Reads environment variables with defaults that work with docker-compose:
- `PORT=3100`, `REDIS_URL=redis://localhost:6379`, `CLICKHOUSE_URL=http://localhost:8123`
- `API_KEYS=test-key` (comma-separated, checked via `Set.has()`)

### Docker Compose: `docker-compose.yml` (root)

4 services:
- `ingest-api` — builds from `./services/ingest`, runs `server.js`, port 3100
- `ingest-worker` — same image, runs `worker.js`
- `redis` — `redis:7-alpine`, port 6379
- `clickhouse` — `clickhouse/clickhouse-server:24-alpine`, ports 8123+9000, mounts `sql/` as init scripts

### Dockerfile: `services/ingest/Dockerfile`

Multi-stage: Node 20 Alpine builder → slim runtime. Runs as non-root `node` user.

### Package: `services/ingest/package.json`

Scripts: `build` (tsc), `dev` (tsx watch server), `dev:worker` (tsx watch worker).

## Full Code

All file contents are in `IMPLEMENTATION_PLAN.md` under "Phase 4 Files". Copy them exactly.

## Verification

```bash
# Build the service
cd c:\Users\utkar\Desktop\Sehmat\SehmatPlatform
pnpm --filter @sehmat/ingest build

# Start Docker stack
docker compose up -d

# Wait for services to be ready (~10s)
# Health check
curl http://localhost:3100/health
# → {"status":"ok"}

# Send a test event with the extensible schema
curl -X POST http://localhost:3100/v1/ingest \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer test-key" \
  -d '[{"exp_id":"test","session_id":"s1","event_category":"INTERACTION","event_action":"ad_click","payload":"{\"ad_id\":\"banner-1\",\"revenue\":0.5}","timestamp":1740000000000}]'
# → {"accepted":1}

# Verify event reached ClickHouse (wait ~2s for worker to consume)
docker compose exec clickhouse clickhouse-client \
  --query "SELECT event_category, event_action, payload FROM sehmat_events"
# → INTERACTION  ad_click  {"ad_id":"banner-1","revenue":0.5}

# Test invalid auth
curl -X POST http://localhost:3100/v1/ingest \
  -H "Authorization: Bearer wrong-key" \
  -d '[{}]'
# → 401 {"error":"Invalid API key"}
```

## Done Criteria
- [ ] `services/ingest/sql/001_events.sql` with extensible schema (LowCardinality, not Enum)
- [ ] `services/ingest/src/server.ts` — API accepts events, pushes to Redis
- [ ] `services/ingest/src/worker.ts` — consumes Redis, enriches, writes ClickHouse
- [ ] `docker-compose.yml` with all 4 services
- [ ] `docker compose up -d` succeeds, health check passes
- [ ] Test event reaches ClickHouse with correct `event_category` and `event_action`
