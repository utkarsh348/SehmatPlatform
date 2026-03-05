// Worker — consumes events from Redis Stream, enriches, writes to ClickHouse.
// Decoupled from API so API stays fast (<50ms) while worker processes at its own pace.
// Consumer Groups ensure at-least-once delivery — if worker crashes, another picks up.

import Redis from 'ioredis';
import { createClient } from '@clickhouse/client';
import { createHash, randomUUID } from 'node:crypto';
import { config } from './config.js';
import { fanoutExport, registerExporters, createExportersFromConfig } from './exporters/index.js';
import type { EnrichedEvent } from './exporters/index.js';
import geoip from 'geoip-lite';

interface WorkerRow extends Record<string, unknown> {
    event_id: string;
    exp_id: string;
    customer_id: string;
    session_id: string;
    user_id: string;
    event_category: string;
    event_action: string;
    payload: string | Record<string, unknown>;
    timestamp: string;
    country_code: string;
    device_type: string;
    browser: string;
    os: string;
}      // Free MaxMind GeoLite2 DB, in-memory lookups
import UAParser from 'ua-parser-js';  // MIT, parses UA strings into structured data

const redis = new Redis(config.redis.url);
const clickhouse = createClient({ url: config.clickhouse.url, database: config.clickhouse.database });

// Register per-customer exporters from config
for (const [customerId, exportConfig] of Object.entries(config.exports.configs)) {
    registerExporters(customerId, exportConfig, createExportersFromConfig);
}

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

    // ioredis xreadgroup returns [streamKey, [[id, fields], ...]][]
    const typed = results as [string, [string, string[]][]][];

    const rows: Record<string, unknown>[] = [];
    const ackIds: string[] = [];

    for (const [, entries] of typed) {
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

            const eventId = randomUUID();
            rows.push({
                event_id: eventId,
                exp_id: event.exp_id || '',
                customer_id: event.customer_id || '',
                session_id: event.session_id || '',
                user_id: event.user_id || '',
                event_category: event.event_category || 'INTERACTION',
                event_action: event.event_action || '',
                payload: JSON.stringify(event.payload || {}),
                // DateTime64(3) accepts Unix ms as integer
                timestamp: event.timestamp ? Number(event.timestamp) : Date.now(),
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

        // Fanout to configured exporters (non-blocking)
        const byCustomer = new Map<string, EnrichedEvent[]>();
        for (const row of rows as WorkerRow[]) {
            const enriched: EnrichedEvent = {
                event_id: row.event_id as string,
                exp_id: row.exp_id as string,
                customer_id: row.customer_id as string,
                session_id: row.session_id as string,
                user_id: row.user_id as string,
                event_category: row.event_category as string,
                event_action: row.event_action as string,
                payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : (row.payload as Record<string, unknown>),
                timestamp: new Date(row.timestamp as string).getTime(),
                country_code: (row.country_code as string) || '',
                device_type: (row.device_type as string) || 'desktop',
                browser: (row.browser as string) || '',
                os: (row.os as string) || '',
            };
            const list = byCustomer.get(enriched.customer_id) || [];
            list.push(enriched);
            byCustomer.set(enriched.customer_id, list);
        }
        for (const [customerId, events] of byCustomer) {
            fanoutExport(customerId, events).catch((err) =>
                console.error(`[Export] Fanout error for ${customerId}:`, err)
            );
        }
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
