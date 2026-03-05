import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Transport } from './transport.js';
import type { ITelemetryEvent } from '@sehmat/bridge';

const baseEvent: ITelemetryEvent = {
    exp_id: 'test',
    session_id: 's1',
    user_id: 'u1',
    event_category: 'INTERACTION',
    event_action: 'click',
    payload: {},
    timestamp: Date.now(),
    perf_timing: 0,
    visibility_state: 'visible',
};

describe('Transport', () => {
    beforeEach(() => {
        vi.stubGlobal('navigator', { sendBeacon: vi.fn(() => true) });
    });
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('enqueues events', () => {
        const t = new Transport('http://localhost:3100', 'test-key');
        t.enqueue(baseEvent);
        t.enqueue({ ...baseEvent, event_action: 'click2' });
        t.destroy();
    });
});
