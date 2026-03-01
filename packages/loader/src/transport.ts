import { ITelemetryEvent, BATCH_SIZE, BATCH_FLUSH_INTERVAL_MS, INGEST_PATH } from '@sehmat/bridge';

// Transport layer batches telemetry events and sends them to the API.
//
// Two HTTP mechanisms:
// 1. fetch(keepalive: true) — for mid-session events. keepalive ensures the
//    request completes even if user navigates away mid-flight.
// 2. navigator.sendBeacon — for exit events (page unload). Beacons are
//    guaranteed to be sent by the browser during page teardown.
//
// Why batch? A single request with 10 events is cheaper than 10 separate requests.
// Retry: exponential backoff on 429/5xx, no retry on 4xx (except 429).

export class Transport {
    private queue: ITelemetryEvent[] = [];
    private flushTimer: ReturnType<typeof setTimeout> | null = null;
    private endpoint: string;
    private customerKey: string;
    private backoffMs = 0;
    private readonly MAX_BACKOFF_MS = 30_000;
    private readonly BACKOFF_MULTIPLIER = 2;
    private readonly INITIAL_BACKOFF_MS = 500;
    private readonly MAX_RETRIES = 3;

    constructor(apiEndpoint: string, customerKey: string) {
        this.endpoint = apiEndpoint.replace(/\/$/, '') + INGEST_PATH;
        this.customerKey = customerKey;

        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') this.flushBeacon();
            });
        }
    }

    enqueue(event: ITelemetryEvent): void {
        this.queue.push(event);
        if (this.queue.length >= BATCH_SIZE) {
            this.flush();
        } else if (!this.flushTimer) {
            this.flushTimer = setTimeout(() => this.flush(), BATCH_FLUSH_INTERVAL_MS);
        }
    }

    // Retry-aware flush with exponential backoff
    private async flush(): Promise<void> {
        if (this.flushTimer) { clearTimeout(this.flushTimer); this.flushTimer = null; }
        if (this.queue.length === 0) return;

        // If we're in backoff, delay the flush
        if (this.backoffMs > 0) {
            this.flushTimer = setTimeout(() => {
                this.backoffMs = 0;
                this.flush();
            }, this.backoffMs);
            return;
        }

        const batch = this.queue.splice(0);
        let lastError: unknown = null;

        for (let attempt = 0; attempt < this.MAX_RETRIES; attempt++) {
            try {
                const res = await fetch(this.endpoint, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${this.customerKey}`,
                    },
                    body: JSON.stringify(batch),
                    keepalive: true,
                });

                if (res.ok) {
                    this.backoffMs = 0;
                    return;
                }

                if (res.status === 429) {
                    const retryAfter = parseInt(res.headers.get('Retry-After') || '0', 10);
                    this.backoffMs = Math.min(
                        retryAfter * 1000 || this.INITIAL_BACKOFF_MS * Math.pow(this.BACKOFF_MULTIPLIER, attempt),
                        this.MAX_BACKOFF_MS
                    );
                    this.queue.unshift(...batch);
                    this.flushTimer = setTimeout(() => {
                        this.backoffMs = 0;
                        this.flush();
                    }, this.backoffMs);
                    return;
                }

                if (res.status >= 400 && res.status < 500) {
                    console.warn(`[Sehmat] Ingest rejected: ${res.status}`);
                    return;
                }

                lastError = new Error(`HTTP ${res.status}`);
            } catch (err) {
                lastError = err;
            }

            if (attempt < this.MAX_RETRIES - 1) {
                await new Promise(r => setTimeout(r, this.INITIAL_BACKOFF_MS * Math.pow(this.BACKOFF_MULTIPLIER, attempt)));
            }
        }

        console.warn('[Sehmat] Failed to send events after retries:', lastError);
    }

    private flushBeacon(): void {
        if (this.queue.length === 0) return;
        const batch = this.queue.splice(0);
        navigator.sendBeacon(this.endpoint,
            new Blob([JSON.stringify({ events: batch, token: this.customerKey })], { type: 'application/json' })
        );
    }

    destroy(): void {
        if (this.flushTimer) clearTimeout(this.flushTimer);
        this.flushBeacon();
    }
}
