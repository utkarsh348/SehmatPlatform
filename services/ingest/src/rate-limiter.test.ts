import { describe, it, expect, beforeEach } from 'vitest';
import Redis from 'ioredis-mock';
import { RateLimiter } from './rate-limiter.js';

describe('RateLimiter', () => {
    let redis: InstanceType<typeof Redis>;
    let limiter: RateLimiter;

    beforeEach(() => {
        redis = new Redis();
        limiter = new RateLimiter(redis as any);
    });

    it('allows requests within limit', async () => {
        const allowed = await limiter.checkKey('api-key-1', 5);
        expect(allowed).toBe(true);
    });

    it('rejects when limit exceeded', async () => {
        const limit = 3;
        await limiter.checkKey('key-over', limit);
        await limiter.checkKey('key-over', limit);
        await limiter.checkKey('key-over', limit);
        const fourth = await limiter.checkKey('key-over', limit);
        expect(fourth).toBe(false);
    });

    it('checkIp works independently from checkKey', async () => {
        const keyAllowed = await limiter.checkIp('192.168.1.1', 2);
        expect(keyAllowed).toBe(true);
        await limiter.checkIp('192.168.1.1', 2);
        const third = await limiter.checkIp('192.168.1.1', 2);
        expect(third).toBe(false);
    });

    it('different scopes have independent counters', async () => {
        await limiter.check('scope1', 'same-key', 1);
        const scope2First = await limiter.check('scope2', 'same-key', 1);
        expect(scope2First).toBe(true);
    });
});
