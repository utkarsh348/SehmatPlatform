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
