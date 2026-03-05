import { EventCategory, CanonicalAction } from '@sehmat/bridge';

/**
 * Tracks active time (only counts time when tab is visible).
 * Used internally for time_spent auto-tracking.
 *
 * @internal
 */
export class ActiveTimeTracker {
    private totalStart: number;
    private activeStart: number;
    private activeMs = 0;
    private isActive = true;

    constructor() {
        this.totalStart = Date.now();
        this.activeStart = Date.now();

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                // Going hidden — bank active time
                if (this.isActive) {
                    this.activeMs += Date.now() - this.activeStart;
                    this.isActive = false;
                }
            } else {
                // Coming back — restart active timer
                this.activeStart = Date.now();
                this.isActive = true;
            }
        });
    }

    getMetrics(): { total_ms: number; active_ms: number } {
        let active = this.activeMs;
        if (this.isActive) {
            active += Date.now() - this.activeStart;
        }
        return {
            total_ms: Date.now() - this.totalStart,
            active_ms: active,
        };
    }
}

/**
 * Tracks which screen the user is on and whether they converted.
 * Used internally for dropoff_stage auto-tracking.
 *
 * @internal
 */
export class ProgressTracker {
    private _currentScreen = 'unknown';
    private _progressPct = 0;
    private _hasConversion = false;

    get currentScreen(): string { return this._currentScreen; }
    get progressPct(): number { return this._progressPct; }
    get hasConversion(): boolean { return this._hasConversion; }

    setScreen(screen: string): void { this._currentScreen = screen; }
    setProgress(pct: number): void { this._progressPct = Math.min(100, Math.max(0, pct)); }
    markConversion(): void { this._hasConversion = true; }
}
