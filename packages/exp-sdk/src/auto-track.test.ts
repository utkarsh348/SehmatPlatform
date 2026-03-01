import { describe, it, expect } from 'vitest';
import { ProgressTracker } from './auto-track.js';

describe('ProgressTracker', () => {
    it('starts with unknown screen and 0 progress', () => {
        const t = new ProgressTracker();
        expect(t.currentScreen).toBe('unknown');
        expect(t.progressPct).toBe(0);
        expect(t.hasConversion).toBe(false);
    });

    it('updates screen via setScreen', () => {
        const t = new ProgressTracker();
        t.setScreen('intro');
        expect(t.currentScreen).toBe('intro');
    });

    it('clamps progress to 0-100', () => {
        const t = new ProgressTracker();
        t.setProgress(150);
        expect(t.progressPct).toBe(100);
        t.setProgress(-10);
        expect(t.progressPct).toBe(0);
    });

    it('marks conversion and hasConversion becomes true', () => {
        const t = new ProgressTracker();
        expect(t.hasConversion).toBe(false);
        t.markConversion();
        expect(t.hasConversion).toBe(true);
    });
});
