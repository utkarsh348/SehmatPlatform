import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

describe('config', () => {
    const origEnv = process.env;

    beforeEach(() => {
        vi.resetModules();
        process.env = { ...origEnv };
    });

    afterEach(() => {
        process.env = origEnv;
    });

    it('reads PORT from env', async () => {
        process.env.PORT = '4000';
        const { config } = await import('./config.js');
        expect(config.port).toBe(4000);
    });

    it('defaults PORT to 3100', async () => {
        delete process.env.PORT;
        const { config } = await import('./config.js');
        expect(config.port).toBe(3100);
    });

    it('reads REDIS_URL from env', async () => {
        process.env.REDIS_URL = 'redis://custom:6380';
        const { config } = await import('./config.js');
        expect(config.redis.url).toBe('redis://custom:6380');
    });

    it('reads CLICKHOUSE_URL from env', async () => {
        process.env.CLICKHOUSE_URL = 'http://ch:8123';
        const { config } = await import('./config.js');
        expect(config.clickhouse.url).toBe('http://ch:8123');
    });

    it('parses CORS_ORIGINS as comma-separated', async () => {
        process.env.CORS_ORIGINS = 'https://a.com,https://b.com';
        const { config } = await import('./config.js');
        expect(config.corsOrigins).toEqual(['https://a.com', 'https://b.com']);
    });

    it('parses EXPORT_CONFIGS as JSON', async () => {
        process.env.EXPORT_CONFIGS = '{"cust1":{"ga4":{"measurement_id":"G-XXX"}}}';
        const { config } = await import('./config.js');
        expect(config.exports.configs).toHaveProperty('cust1');
        expect(config.exports.configs.cust1).toHaveProperty('ga4');
    });

    it('returns empty object for invalid EXPORT_CONFIGS', async () => {
        process.env.EXPORT_CONFIGS = 'not-json';
        const { config } = await import('./config.js');
        expect(config.exports.configs).toEqual({});
    });
});
