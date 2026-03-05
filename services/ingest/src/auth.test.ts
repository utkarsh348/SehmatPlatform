import { describe, it, expect, beforeEach } from 'vitest';
import { loadKeys, validateApiKey, getCustomerKeys } from './auth.js';

describe('auth', () => {
    beforeEach(() => {
        getCustomerKeys().clear();
    });

    describe('loadKeys', () => {
        it('loads legacy comma-separated keys with dev customer', () => {
            loadKeys('test-key, another-key');
            const keys = getCustomerKeys();
            expect(keys.size).toBe(2);
            const t1 = keys.get('test-key');
            expect(t1).toBeDefined();
            expect(t1?.customer_id).toBe('dev');
            expect(t1?.allowed_origins).toEqual(['*']);
            expect(t1?.rate_limit).toBe(500);
            expect(t1?.active).toBe(true);
            const t2 = keys.get('another-key');
            expect(t2?.customer_id).toBe('dev');
        });

        it('loads full format key:customer_id:origins', () => {
            loadKeys('prod-key:acme:origin1.com,origin2.com');
            const keys = getCustomerKeys();
            expect(keys.size).toBe(1);
            const entry = keys.get('prod-key');
            expect(entry?.customer_id).toBe('acme');
            expect(entry?.allowed_origins).toEqual(['origin1.com', 'origin2.com']);
        });

        it('loads multiple keys with pipe separator', () => {
            loadKeys('key1:c1:https://a.com|key2:c2:*');
            const keys = getCustomerKeys();
            expect(keys.size).toBe(2);
            expect(keys.get('key1')?.customer_id).toBe('c1');
            expect(keys.get('key2')?.allowed_origins).toEqual(['*']);
        });

        it('skips malformed entries', () => {
            loadKeys('key1:c1:o1||key2:c2');
            const keys = getCustomerKeys();
            expect(keys.size).toBe(2);
        });
    });

    describe('validateApiKey', () => {
        it('returns null for unknown key', () => {
            loadKeys('test-key');
            expect(validateApiKey('wrong-key', undefined)).toBeNull();
        });

        it('returns customer for valid key with wildcard origins', () => {
            loadKeys('test-key');
            const result = validateApiKey('test-key', undefined);
            expect(result).not.toBeNull();
            expect(result?.customer_id).toBe('dev');
        });

        it('returns customer for valid key with origin when origins include *', () => {
            loadKeys('test-key');
            expect(validateApiKey('test-key', 'https://any-origin.com')).not.toBeNull();
        });

        it('returns null when origin required but not provided', () => {
            loadKeys('prod-key:acme:acme.com');
            expect(validateApiKey('prod-key', undefined)).toBeNull();
        });

        it('returns customer when origin matches whitelist', () => {
            loadKeys('prod-key:acme:acme.com,www.acme.com');
            expect(validateApiKey('prod-key', 'acme.com')).not.toBeNull();
            expect(validateApiKey('prod-key', 'acme.com/path')).not.toBeNull();
            expect(validateApiKey('prod-key', 'www.acme.com')).not.toBeNull();
        });

        it('returns null when origin does not match', () => {
            loadKeys('prod-key:acme:acme.com');
            expect(validateApiKey('prod-key', 'evil.com')).toBeNull();
        });
    });
});
