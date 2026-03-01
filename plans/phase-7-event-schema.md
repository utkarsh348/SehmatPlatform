# Phase 7: Canonical Event Schema + Auto-Tracking

> **Context:** Read `plans/MASTER_PLAN.md` for full system context.
> **Depends on:** Phase 6 (security must be in place before schema changes)
> **Estimated effort:** 3–4 hours

## Goal

Define a **canonical set of event actions** so that every experience automatically tracks session lifecycle, time spent, and drop-off. Game developers should only need to fire interaction/conversion events — the SDK handles the rest.

## Canonical Events

### Auto-Tracked by SDK (game dev does NOT call these)

| Event | Category | Action | Payload | When Fired |
|---|---|---|---|---|
| Session Start | `SYSTEM` | `session_start` | `{ referrer, page_url, screen_width, screen_height }` | On `init()` completion |
| Time Spent | `SYSTEM` | `time_spent` | `{ total_ms, active_ms }` | On page visibility change + unload |
| Drop-off Stage | `SYSTEM` | `dropoff_stage` | `{ last_screen, progress_pct }` | On unload if no conversion fired |

### Manually Tracked by Game Dev

| Event | Category | Action | Required Payload |
|---|---|---|---|
| Screen View | `IMPRESSION` | `screen_viewed` | `{ screen: string }` |
| Interaction Start | `INTERACTION` | `interaction_start` | `{ screen: string }` |
| Interaction Complete | `INTERACTION` | `interaction_complete` | `{ screen: string, duration_ms: number }` |
| CTA Click | `CONVERSION` | `cta_click` | `{ cta_id: string, cta_text: string, cta_url?: string }` |
| Share Event | `CONVERSION` | `share_event` | `{ platform: string, content_id?: string }` |
| Form Submit | `CONVERSION` | `form_submitted` | `{ fields_captured: string[] }` |
| Ad Click | `INTERACTION` | `ad_click` | `{ ad_id: string, revenue?: number }` |

## Files to Create/Modify

---

### Step 1: Add Canonical Action Constants to Bridge

**File: `packages/bridge/src/types.ts` [MODIFY]**

Add after the `EventCategory` enum:

```typescript
// === CANONICAL EVENT ACTIONS ===
// Standard action names. Game devs CAN also use custom actions — these are the "blessed" ones
// that the dashboard and exports know about out of the box.
export enum CanonicalAction {
  // Auto-tracked by SDK
  SESSION_START       = 'session_start',
  TIME_SPENT          = 'time_spent',
  DROPOFF_STAGE       = 'dropoff_stage',

  // Manual — game dev fires these
  SCREEN_VIEWED       = 'screen_viewed',
  INTERACTION_START   = 'interaction_start',
  INTERACTION_COMPLETE = 'interaction_complete',
  CTA_CLICK           = 'cta_click',
  SHARE_EVENT         = 'share_event',
  FORM_SUBMITTED      = 'form_submitted',
  AD_CLICK            = 'ad_click',
}

// Typed payload interfaces for canonical events
export interface SessionStartPayload {
  referrer: string;
  page_url: string;
  screen_width: number;
  screen_height: number;
}

export interface TimeSpentPayload {
  total_ms: number;
  active_ms: number;
}

export interface DropoffPayload {
  last_screen: string;
  progress_pct: number;
}

export interface CtaClickPayload {
  cta_id: string;
  cta_text: string;
  cta_url?: string;
}

export interface ShareEventPayload {
  platform: string;
  content_id?: string;
}
```

**File: `packages/bridge/src/index.ts` [MODIFY]** — confirm it already has `export * from './types.js'` (it does).

**Verification:** `pnpm --filter @sehmat/bridge build`

---

### Step 2: Create Auto-Tracking Module

**File: `packages/exp-sdk/src/auto-track.ts` [NEW]**

```typescript
import { EventCategory, CanonicalAction } from '@sehmat/bridge';

// Tracks active time (only counts time when tab is visible)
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

// Tracks which screen the user is on and whether they converted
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
```

---

### Step 3: Modify SehmatExperience to Add Auto-Tracking

**File: `packages/exp-sdk/src/SehmatExperience.ts` [MODIFY]**

Key changes:
1. Import and use `ActiveTimeTracker` and `ProgressTracker`
2. Auto-fire `session_start` on init
3. Auto-fire `time_spent` on visibility change and beforeunload
4. Auto-fire `dropoff_stage` on unload if no conversion
5. Expose `setScreen()` and `setProgress()` for devs

```typescript
import {
    MessageType, EventCategory, ISehmatConfig, ITelemetryEvent,
    IPostMessage, IResizeData, MESSAGE_NAMESPACE, HEARTBEAT_INTERVAL_MS,
    CanonicalAction,
} from '@sehmat/bridge';
import { ActiveTimeTracker, ProgressTracker } from './auto-track.js';

class SehmatExperience {
    private config: ISehmatConfig | null = null;
    private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    private sessionId: string;
    private initialized = false;
    private timeTracker: ActiveTimeTracker | null = null;
    private progressTracker = new ProgressTracker();

    constructor() {
        this.sessionId = typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : Math.random().toString(36).slice(2) + Date.now().toString(36);
    }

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

    resize(height: number): void {
        this.postToParent(MessageType.RESIZE, {
            exp_id: this.config?.exp_id || '', height
        } as IResizeData & { exp_id: string });
    }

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
        window.parent.postMessage(msg, '*');
    }
}

export default SehmatExperience;
```

---

### Step 4: Update exp-sdk Exports

**File: `packages/exp-sdk/src/index.ts` [MODIFY]**

```typescript
import SehmatExperience from './SehmatExperience.js';
const Sehmat = new SehmatExperience();
export default Sehmat;
export { SehmatExperience, Sehmat };
export { EventCategory, CanonicalAction } from '@sehmat/bridge';
```

---

### Step 5: Rebuild and Verify

```bash
# Build from root
pnpm --filter @sehmat/bridge build
pnpm --filter @sehmat/exp-sdk build

# Verify build output includes auto-track
ls packages/exp-sdk/dist/
# → should include index.js with auto-tracking embedded
```

---

## Done Criteria

- [ ] `CanonicalAction` enum added to `@sehmat/bridge`
- [ ] Typed payload interfaces for canonical events
- [ ] `auto-track.ts` created with `ActiveTimeTracker` + `ProgressTracker`
- [ ] `SehmatExperience.ts` auto-fires `session_start` on init
- [ ] `SehmatExperience.ts` auto-fires `time_spent` on visibility/unload
- [ ] `SehmatExperience.ts` auto-fires `dropoff_stage` on unload (no conversion)
- [ ] `setScreen()` and `setProgress()` exposed for devs
- [ ] Conversion tracking auto-marks `hasConversion` to suppress dropoff
- [ ] `CanonicalAction` re-exported from `@sehmat/exp-sdk`
- [ ] Both packages build successfully
