import Redis from 'ioredis';

// Sliding-window rate limiter using Redis INCR + EXPIRE.
// Two scopes: per-API-key (customer-level) and per-IP (abuse prevention).

export class RateLimiter {
    constructor(private redis: Redis) { }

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
