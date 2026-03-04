import {
    MessageType, EventCategory, ISehmatConfig, ITelemetryEvent,
    IPostMessage, IResizeData, MESSAGE_NAMESPACE, HEARTBEAT_INTERVAL_MS,
    CanonicalAction, INGEST_PATH,
} from '@sehmat/bridge';
import { ActiveTimeTracker, ProgressTracker } from './auto-track.js';
import { getUserId } from './user-id.js';

/**
 * Developer-facing SDK for building Sehmat experiences (games, quizzes, simulations).
 *
 * @example
 * ```javascript
 * import Sehmat from '@sehmat/exp-sdk';
 * await Sehmat.init({ exp_id: 'my-quiz' });
 * Sehmat.track('INTERACTION', 'clicked_start');
 * Sehmat.track('CONVERSION', 'form_submitted', { email: true });
 * Sehmat.resize(450);
 * ```
 *
 * @see README.md for full API documentation
 */
class SehmatExperience {
    private config: ISehmatConfig | null = null;
    private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    private sessionId: string;
    private userId: string;
    private initialized = false;
    private timeTracker: ActiveTimeTracker | null = null;
    private progressTracker = new ProgressTracker();
    private exitEventsSent = false;

    constructor() {
        // Unique session ID per visitor (ephemeral, per page load)
        this.sessionId = typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : Math.random().toString(36).slice(2) + Date.now().toString(36);

        // Persistent user ID across sessions (from localStorage/cookie)
        this.userId = getUserId();
    }

    /**
     * Initialize the SDK. Must be called first.
     * Fires SEHMAT_INIT, waits for SEHMAT_CONFIG from Loader, starts heartbeat + auto-tracking.
     *
     * @param options - Optional init options
     * @param options.exp_id - Experience ID override (usually inferred from Loader)
     * @returns Config from Loader (exp_id, customer_id, brand, etc.)
     */
    async init(options?: { exp_id?: string }): Promise<ISehmatConfig> {
        if (this.initialized) return this.config!;

        return new Promise((resolve) => {
            const handler = (event: MessageEvent) => {
                const msg = event.data as IPostMessage<ISehmatConfig>;
                if (msg?.namespace !== MESSAGE_NAMESPACE || msg.type !== MessageType.SEHMAT_CONFIG) return;
                this.config = msg.data;
                this.initialized = true;
                window.removeEventListener('message', handler);
                this.startHeartbeat();
                this.startAutoTracking();
                resolve(this.config);
            };
            window.addEventListener('message', handler);

            // Tell the Loader "I'm alive"
            this.postToParent(MessageType.SEHMAT_INIT, { exp_id: options?.exp_id || '' });
        });
    }

    // === AUTO-TRACKING SETUP ===
    private startAutoTracking(): void {
        this.timeTracker = new ActiveTimeTracker();

        // Auto: session_start
        this.track(EventCategory.SYSTEM, CanonicalAction.SESSION_START, {
            referrer: document.referrer,
            page_url: window.location.href,
            screen_width: window.innerWidth,
            screen_height: window.innerHeight,
        });

        const onExit = () => {
            if (this.exitEventsSent) return;
            this.exitEventsSent = true;

            const events: ITelemetryEvent[] = [];
            if (this.timeTracker) {
                events.push(this.buildEvent(EventCategory.SYSTEM, CanonicalAction.TIME_SPENT, this.timeTracker.getMetrics()));
            }
            if (!this.progressTracker.hasConversion) {
                events.push(this.buildEvent(EventCategory.SYSTEM, CanonicalAction.DROPOFF_STAGE, {
                    last_screen: this.progressTracker.currentScreen,
                    progress_pct: this.progressTracker.progressPct,
                }));
            }
            if (events.length === 0) return;

            // Send directly via fetch(keepalive) — postMessage to parent is unreliable on tab close
            // because the parent's setTimeout may be cancelled before it flushes.
            if (this.config?.customer_key && this.config?.api_endpoint) {
                this.sendDirectToIngest(events);
            } else {
                events.forEach((e) => this.postToParent(MessageType.TELEMETRY, e));
            }
        };

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                onExit();
            } else {
                this.exitEventsSent = false;  // Reset when user returns so we send again on next exit
            }
        });
        window.addEventListener('beforeunload', onExit);
        window.addEventListener('pagehide', onExit);  // More reliable than beforeunload in Safari/mobile
    }

    // === PUBLIC API ===

    /**
     * Track a user interaction event.
     *
     * @param category - Funnel stage: IMPRESSION | INTERACTION | CONVERSION | SYSTEM
     * @param action - Free-form action: 'ad_click', 'level_complete', 'form_submitted', etc.
     * @param payload - Optional extra data (any JSON-serializable object)
     */
    track(category: EventCategory | string, action: string, payload: Record<string, unknown> = {}): void {
        if (!this.initialized) {
            console.warn('[Sehmat] Call Sehmat.init() before tracking.');
            return;
        }

        // Auto-detect conversions for dropoff tracking
        if (category === EventCategory.CONVERSION) {
            this.progressTracker.markConversion();
        }

        // Auto-update screen for progress tracking
        if (action === CanonicalAction.SCREEN_VIEWED && payload.screen) {
            this.progressTracker.setScreen(payload.screen as string);
        }

        const event: ITelemetryEvent = {
            exp_id: this.config!.exp_id,
            session_id: this.sessionId,
            user_id: this.userId,
            event_category: category as EventCategory,
            event_action: action,
            payload,
            timestamp: Date.now(),
            perf_timing: Math.round(performance.now()),
            visibility_state: document.visibilityState,
        };
        this.postToParent(MessageType.TELEMETRY, event);
    }

    /**
     * Set current screen for dropoff tracking. Call when user navigates.
     *
     * @param screen - Screen identifier (e.g. 'intro', 'question-1', 'results')
     */
    setScreen(screen: string): void {
        this.progressTracker.setScreen(screen);
    }

    // Set progress percentage (0–100) for dropoff tracking
    setProgress(pct: number): void {
        this.progressTracker.setProgress(pct);
    }

    /**
     * Tell the Loader to resize the iframe to fit this content.
     *
     * @param height - Desired iframe height in pixels
     */
    resize(height: number): void {
        this.postToParent(MessageType.RESIZE, { exp_id: this.config?.exp_id || '', height } as IResizeData & { exp_id: string });
    }

    /**
     * Clean shutdown. Stops heartbeat, notifies Loader.
     */
    destroy(): void {
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.postToParent(MessageType.DESTROY, {});
        this.initialized = false;
    }

    private startHeartbeat(): void {
        this.heartbeatTimer = setInterval(() => {
            this.postToParent(MessageType.HEARTBEAT, this.config?.exp_id || '');
        }, HEARTBEAT_INTERVAL_MS);
    }

    private postToParent(type: MessageType, data: unknown): void {
        const msg: IPostMessage = { namespace: MESSAGE_NAMESPACE, type, data, timestamp: Date.now() };
        window.parent.postMessage(msg, '*');  // window.parent = Loader's window (we're in iframe)
    }

    private buildEvent(category: EventCategory | string, action: string, payload: Record<string, unknown>): ITelemetryEvent {
        return {
            exp_id: this.config!.exp_id,
            session_id: this.sessionId,
            user_id: this.userId,
            event_category: category as EventCategory,
            event_action: action,
            payload,
            timestamp: Date.now(),
            perf_timing: Math.round(performance.now()),
            visibility_state: document.visibilityState,
        };
    }

    /** Send events directly to ingest API. Used for exit events on tab close when postMessage is unreliable. */
    private sendDirectToIngest(events: ITelemetryEvent[]): void {
        const endpoint = (this.config!.api_endpoint.replace(/\/$/, '') + INGEST_PATH);
        fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.config!.customer_key}`,
            },
            body: JSON.stringify(events),
            keepalive: true,
        }).catch(() => { /* fire-and-forget on unload */ });
    }
}

export default SehmatExperience;
