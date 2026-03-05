/**
 * Standalone local dev server — replaces Docker Compose for local testing.
 * Runs the ingest API + in-memory Redis + event store + static file server.
 * No external Redis or ClickHouse required.
 *
 * Security: Uses the FULL auth + rate limiting + validation pipeline,
 * identical to production. Rate limiting uses ioredis-mock (in-memory).
 *
 * Usage: npx tsx services/ingest/src/dev-server.ts
 *        (or: pnpm dev:local from root)
 */

import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { config } from './config.js';
import { loadKeys, validateApiKey } from './auth.js';
import { RateLimiter } from './rate-limiter.js';
import { validateBatch, validateEvent } from './validator.js';
import { RATE_LIMIT_PER_KEY, RATE_LIMIT_PER_IP } from '@sehmat/bridge';
import RedisMock from 'ioredis-mock';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import UAParser from 'ua-parser-js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const projectRoot = resolve(__dirname, '..', '..', '..');

// Load customer keys (dev mode: legacy comma-separated format)
loadKeys(process.env.API_KEYS || 'test-key');

// ─── In-memory Redis for rate limiting (no external Redis needed) ───
const redis = new RedisMock();
const rateLimiter = new RateLimiter(redis as any);

// ─── In-memory event store (replaces Redis + ClickHouse for local dev) ───
interface StoredEvent {
    id: number;
    exp_id: string;
    customer_id: string;
    session_id: string;
    user_id: string;
    event_category: string;
    event_action: string;
    payload: string;
    timestamp: string;
    perf_timing_ms: number;
    visibility_state: string;
    device_type: string;
    browser: string;
    browser_version: string;
    os: string;
    ip_hash: string;
    referrer: string;
    ingested_at: string;
}

const eventStore: StoredEvent[] = [];
let eventIdCounter = 0;

const app = Fastify({ logger: true });

await app.register(cors, { origin: config.corsOrigins, methods: ['GET', 'POST', 'OPTIONS'] });

// ─── Static file serving (replaces needing a separate web server) ───
await app.register(fastifyStatic, {
    root: projectRoot,
    prefix: '/',
    decorateReply: false,
});

// ─── Health check ───
app.get('/health', async () => ({ status: 'ok', mode: 'local-dev', events_stored: eventStore.length }));

// ─── Ingest API (same contract as the Docker version, with auth + validation) ───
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
        reply.header('Retry-After', '60');
        return reply.status(429).send({ error: 'Rate limit exceeded (per-key)', retry_after_sec: 60 });
    }

    // 4. Rate limit — per-IP
    const clientIp = (request.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || request.ip || 'unknown';
    const ipAllowed = await rateLimiter.checkIp(clientIp, RATE_LIMIT_PER_IP);
    if (!ipAllowed) {
        reply.header('Retry-After', '60');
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
        for (const w of eventResult.warnings) {
            request.log.warn({ eventIndex: i, warning: w }, 'Validation warning');
        }
    }

    // 7. Enrich and store in memory (mirrors worker.ts enrichment)
    const ua = new UAParser(request.headers['user-agent'] || '');
    const ip = clientIp;

    for (const event of events) {
        const stored: StoredEvent = {
            id: ++eventIdCounter,
            exp_id: (event.exp_id as string) || '',
            customer_id: customer.customer_id,
            session_id: (event.session_id as string) || '',
            user_id: (event.user_id as string) || '',
            event_category: (event.event_category as string) || 'INTERACTION',
            event_action: (event.event_action as string) || '',
            payload: JSON.stringify(event.payload || {}),
            timestamp: event.timestamp
                ? new Date(event.timestamp as number).toISOString()
                : new Date().toISOString(),
            perf_timing_ms: (event.perf_timing as number) || 0,
            visibility_state: (event.visibility_state as string) || 'visible',
            device_type: ua.getDevice().type || 'desktop',
            browser: ua.getBrowser().name || '',
            browser_version: ua.getBrowser().version || '',
            os: ua.getOS().name || '',
            ip_hash: ip ? createHash('sha256').update(ip).digest('hex') : '',
            referrer: request.headers.referer || '',
            ingested_at: new Date().toISOString(),
        };
        eventStore.push(stored);
    }

    app.log.info(`✅ Ingested ${events.length} events (total: ${eventStore.length})`);
    return reply.status(200).send({ accepted: events.length });
});

// ─── Query stored events (replaces ClickHouse queries for dev) ───
app.get('/v1/events', async (request, reply) => {
    const query = request.query as Record<string, string>;
    let filtered = eventStore;

    if (query.exp_id) filtered = filtered.filter(e => e.exp_id === query.exp_id);
    if (query.category) filtered = filtered.filter(e => e.event_category === query.category);
    if (query.limit) filtered = filtered.slice(-parseInt(query.limit, 10));

    return reply.send({
        total: filtered.length,
        events: filtered.map(({ id, event_category, event_action, exp_id, session_id, user_id, payload, timestamp }) => ({
            id, event_category, event_action, exp_id, session_id, user_id, payload, timestamp,
        })),
    });
});

// ─── Start ───
const port = config.port;
await app.listen({ port, host: '0.0.0.0' });

console.log(`
┌──────────────────────────────────────────────────────────┐
│  🚀 Sehmat Local Dev Server (Secured)                    │
│                                                          │
│  API:      http://localhost:${port}                       │
│  Health:   http://localhost:${port}/health                 │
│  Events:   http://localhost:${port}/v1/events              │
│                                                          │
│  Test page: http://localhost:${port}/examples/test-embed.html  │
│                                                          │
│  Mode: In-memory (no external Redis/ClickHouse needed)   │
│  Auth: Domain-bound API keys + validation                │
│  Rate limit: ${RATE_LIMIT_PER_IP} req/min per IP, ${RATE_LIMIT_PER_KEY} req/min per key  │
└──────────────────────────────────────────────────────────┘
`);
