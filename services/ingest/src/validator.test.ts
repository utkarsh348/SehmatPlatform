import { describe, it, expect } from 'vitest';
import { validateBatch, validateEvent } from './validator.js';
import { CanonicalAction } from '@sehmat/bridge';

describe('validateBatch', () => {
    it('rejects non-array body', () => {
        const r = validateBatch({ foo: 1 });
        expect(r.valid).toBe(false);
        expect(r.errors).toContain('Body must be an array');
    });

    it('rejects empty array', () => {
        const r = validateBatch([]);
        expect(r.valid).toBe(false);
        expect(r.errors).toContain('Array must not be empty');
    });

    it('rejects batch exceeding MAX_BATCH_SIZE', () => {
        const big = Array(51).fill({ exp_id: 'x', session_id: 's', user_id: 'u1', event_category: 'SYSTEM', event_action: 'session_start', timestamp: 1 });
        const r = validateBatch(big);
        expect(r.valid).toBe(false);
        expect(r.errors[0]).toMatch(/Max 50/);
    });

    it('accepts valid batch structure', () => {
        const r = validateBatch([{ exp_id: 'x', session_id: 's', user_id: 'u1', event_category: 'SYSTEM', event_action: 'session_start', timestamp: 1 }]);
        expect(r.valid).toBe(true);
    });
});

describe('validateEvent', () => {
    const baseEvent = {
        exp_id: 'test',
        session_id: 's1',
        user_id: 'u1',
        event_category: 'CONVERSION',
        event_action: 'cta_click',
        payload: {},
        timestamp: 1740000000000,
    };

    it('rejects missing exp_id', () => {
        const r = validateEvent({ ...baseEvent, exp_id: undefined });
        expect(r.valid).toBe(false);
        expect(r.errors.some(e => e.includes('exp_id'))).toBe(true);
    });

    it('rejects missing user_id', () => {
        const r = validateEvent({ ...baseEvent, user_id: undefined });
        expect(r.valid).toBe(false);
        expect(r.errors.some(e => e.includes('user_id'))).toBe(true);
    });

    it('rejects invalid category', () => {
        const r = validateEvent({ ...baseEvent, event_category: 'INVALID' });
        expect(r.valid).toBe(false);
        expect(r.errors.some(e => e.includes('category'))).toBe(true);
    });

    it('accepts canonical cta_click with missing payload fields but adds warnings', () => {
        const r = validateEvent(baseEvent);
        expect(r.valid).toBe(true);
        expect(r.warnings.some(w => w.includes('cta_id'))).toBe(true);
        expect(r.warnings.some(w => w.includes('cta_text'))).toBe(true);
    });

    it('accepts canonical cta_click with full payload and no warnings', () => {
        const r = validateEvent({
            ...baseEvent,
            payload: { cta_id: 'btn-1', cta_text: 'Sign Up' },
        });
        expect(r.valid).toBe(true);
        expect(r.warnings.filter(w => w.includes('cta_'))).toHaveLength(0);
    });

    it('accepts custom action with warning', () => {
        const r = validateEvent({
            ...baseEvent,
            event_action: 'custom_thing',
        });
        expect(r.valid).toBe(true);
        expect(r.warnings.some(w => w.includes('Custom action'))).toBe(true);
    });

    it('validates session_start payload fields', () => {
        const r = validateEvent({
            exp_id: 'x',
            session_id: 's',
            user_id: 'u1',
            event_category: 'SYSTEM',
            event_action: CanonicalAction.SESSION_START,
            payload: {},
            timestamp: 1,
        });
        expect(r.valid).toBe(true);
        expect(r.warnings.some(w => w.includes('referrer'))).toBe(true);
        expect(r.warnings.some(w => w.includes('page_url'))).toBe(true);
    });

    it('validates time_spent payload fields', () => {
        const r = validateEvent({
            exp_id: 'x',
            session_id: 's',
            user_id: 'u1',
            event_category: 'SYSTEM',
            event_action: CanonicalAction.TIME_SPENT,
            payload: { total_ms: 1000, active_ms: 500 },
            timestamp: 1,
        });
        expect(r.valid).toBe(true);
        expect(r.warnings.filter(w => w.includes('total_ms') || w.includes('active_ms'))).toHaveLength(0);
    });
});
