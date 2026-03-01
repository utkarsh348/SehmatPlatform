import { WATCHDOG_TIMEOUT_MS } from '@sehmat/bridge';

// Watchdog ensures a broken experience never degrades the host page.
// Starts a 3s timer per experience. If no SEHMAT_INIT arrives, fires Ghost Mode.
// This is critical for customer trust — their page must never break because of us.

type WatchdogEntry = {
    timerId: ReturnType<typeof setTimeout>;
    container: HTMLElement;
};

export class Watchdog {
    private timers = new Map<string, WatchdogEntry>();
    private onTimeoutCallback: ((expId: string, container: HTMLElement) => void) | null = null;

    // Register a callback that fires when an experience times out
    onTimeout(cb: (expId: string, container: HTMLElement) => void): void {
        this.onTimeoutCallback = cb;
    }

    // Start watching. If cancel() isn't called within 3s, the callback fires.
    start(expId: string, container: HTMLElement): void {
        this.clear(expId);
        const timerId = setTimeout(() => {
            this.onTimeoutCallback?.(expId, container);
            this.timers.delete(expId);
        }, WATCHDOG_TIMEOUT_MS);
        this.timers.set(expId, { timerId, container });
    }

    // Experience proved it's alive — cancel the kill timer
    cancel(expId: string): void {
        this.clear(expId);
    }

    clear(expId: string): void {
        const entry = this.timers.get(expId);
        if (entry) {
            clearTimeout(entry.timerId);
            this.timers.delete(expId);
        }
    }

    clearAll(): void {
        for (const [id] of this.timers) this.clear(id);
    }
}
