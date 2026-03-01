// Ingestion API — receives batched events from the Loader SDK.
// Flow: Browser → POST /v1/ingest → Auth → Rate Limit → Validate → Push to Redis Stream
// Security: domain-bound API keys, per-key + per-IP rate limiting, payload validation.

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
