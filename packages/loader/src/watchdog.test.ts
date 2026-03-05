import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Watchdog } from './watchdog.js';
import { WATCHDOG_TIMEOUT_MS } from '@sehmat/bridge';

describe('Watchdog', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('fires callback when not cancelled within timeout', () => {
        const cb = vi.fn();
        const container = document.createElement('div');
        const w = new Watchdog();
        w.onTimeout(cb);
        w.start('exp-1', container);
        vi.advanceTimersByTime(WATCHDOG_TIMEOUT_MS);
        expect(cb).toHaveBeenCalledWith('exp-1', container);
    });

    it('does not fire when cancelled before timeout', () => {
        const cb = vi.fn();
        const container = document.createElement('div');
        const w = new Watchdog();
        w.onTimeout(cb);
        w.start('exp-1', container);
        vi.advanceTimersByTime(WATCHDOG_TIMEOUT_MS - 100);
        w.cancel('exp-1');
        vi.advanceTimersByTime(200);
        expect(cb).not.toHaveBeenCalled();
    });

    it('clear removes timer', () => {
        const cb = vi.fn();
        const container = document.createElement('div');
        const w = new Watchdog();
        w.onTimeout(cb);
        w.start('exp-1', container);
        w.clear('exp-1');
        vi.advanceTimersByTime(WATCHDOG_TIMEOUT_MS);
        expect(cb).not.toHaveBeenCalled();
    });

    it('clearAll clears all timers', () => {
        const cb = vi.fn();
        const w = new Watchdog();
        w.onTimeout(cb);
        w.start('exp-1', document.createElement('div'));
        w.start('exp-2', document.createElement('div'));
        w.clearAll();
        vi.advanceTimersByTime(WATCHDOG_TIMEOUT_MS);
        expect(cb).not.toHaveBeenCalled();
    });

    it('restarting same expId replaces previous timer', () => {
        const cb = vi.fn();
        const container = document.createElement('div');
        const w = new Watchdog();
        w.onTimeout(cb);
        w.start('exp-1', container);
        vi.advanceTimersByTime(WATCHDOG_TIMEOUT_MS - 500);
        w.start('exp-1', container);  // restart - resets timer
        vi.advanceTimersByTime(WATCHDOG_TIMEOUT_MS - 100);  // still before new timeout
        expect(cb).not.toHaveBeenCalled();
        vi.advanceTimersByTime(200);  // past new timeout
        expect(cb).toHaveBeenCalledTimes(1);
    });
});
