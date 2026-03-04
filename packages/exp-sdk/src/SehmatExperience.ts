import {
    MessageType, EventCategory, ISehmatConfig, ITelemetryEvent,
    IPostMessage, IResizeData, MESSAGE_NAMESPACE, HEARTBEAT_INTERVAL_MS,
    CanonicalAction,
} from '@sehmat/bridge';
import { ActiveTimeTracker, ProgressTracker } from './auto-track.js';
import { getUserId } from './user-id.js';

// Developer-facing SDK for building experiences.
// Usage:
//   import Sehmat from '@sehmat/exp-sdk';
//   await Sehmat.init({ exp_id: 'my-quiz' });
//   Sehmat.track('INTERACTION', 'clicked_start');
//   Sehmat.track('CONVERSION', 'form_submitted', { email: true });
//   Sehmat.resize(450);

class SehmatExperience {
    private config: ISehmatConfig | null = null;
    private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    private sessionId: string;
    private userId: string;
    private initialized = false;
    private timeTracker: ActiveTimeTracker | null = null;
    private progressTracker = new ProgressTracker();

    constructor() {
        // Unique session ID per visitor
        this.sessionId = typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : Math.random().toString(36).slice(2) + Date.now().toString(36);
        this.userId = getUserId();
    }

    // Must be called first. Fires SEHMAT_INIT, waits for SEHMAT_CONFIG, starts heartbeat + auto-tracking.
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

        // Auto: time_spent on visibility change + unload
        const sendTimeSpent = () => {
            if (!this.timeTracker) return;
            this.track(EventCategory.SYSTEM, CanonicalAction.TIME_SPENT, this.timeTracker.getMetrics());
        };

        // Auto: dropoff_stage on unload (only if no conversion)
        const sendDropoff = () => {
            if (this.progressTracker.hasConversion) return;
            this.track(EventCategory.SYSTEM, CanonicalAction.DROPOFF_STAGE, {
                last_screen: this.progressTracker.currentScreen,
                progress_pct: this.progressTracker.progressPct,
            });
        };

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') sendTimeSpent();
        });
        window.addEventListener('beforeunload', () => {
            sendTimeSpent();
            sendDropoff();
        });
    }

    // === PUBLIC API ===

    // Track a user interaction event.
    // category: 'IMPRESSION' | 'INTERACTION' | 'CONVERSION' | 'SYSTEM'
    // action: any string — 'ad_click', 'level_complete', 'discount_redeemed', etc.
    // payload: optional extra data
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

    // Set current screen (updates dropoff tracking)
    setScreen(screen: string): void {
        this.progressTracker.setScreen(screen);
    }

    // Set progress percentage (0–100) for dropoff tracking
    setProgress(pct: number): void {
        this.progressTracker.setProgress(pct);
    }

    // Tell the Loader to resize the iframe to fit this content
    resize(height: number): void {
        this.postToParent(MessageType.RESIZE, { exp_id: this.config?.exp_id || '', height } as IResizeData & { exp_id: string });
    }

    // Clean shutdown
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
}

export default SehmatExperience;
