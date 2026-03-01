// Centralized config — reads env vars with sensible defaults for docker-compose dev.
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
    exports: {
        // Per-customer export configs loaded from env/JSON
        // Format: JSON string of { customerId: ExportConfig }
        configs: (() => {
            try {
                return JSON.parse(process.env.EXPORT_CONFIGS || '{}') as Record<string, import('./exporters/types.js').ExportConfig>;
            } catch {
                return {};
            }
        })(),
    },
};
// Note: API_KEYS is now handled by auth.ts loadKeys()
