// === MESSAGE TYPES ===
// The "verbs" of the Loader ↔ Experience postMessage protocol.
export enum MessageType {
    SEHMAT_INIT = 'SEHMAT_INIT',    // Experience → Loader: "I'm ready, send me config"
    SEHMAT_CONFIG = 'SEHMAT_CONFIG',  // Loader → Experience: "Here's brand data + settings"
    HEARTBEAT = 'HEARTBEAT',      // Experience → Loader: "I'm still running" (prevents Watchdog kill)
    TELEMETRY = 'TELEMETRY',      // Experience → Loader: "User did something"
    RESIZE = 'RESIZE',         // Experience → Loader: "Change my iframe height to X"
    DESTROY = 'DESTROY',        // Either direction: "Shut down gracefully"
}

// === EVENT CATEGORIES ===
// Fixed set of 4 high-level funnel stages. Rarely changes.
// Used for aggregate analysis: impressions → interactions → conversions
export enum EventCategory {
    IMPRESSION = 'IMPRESSION',    // User saw something (screen load, widget appear)
    INTERACTION = 'INTERACTION',   // User did something (click, swipe, answer)
    CONVERSION = 'CONVERSION',    // User completed a goal (form submit, purchase)
    SYSTEM = 'SYSTEM',        // Internal events (errors, heartbeat, performance)
}

// === CANONICAL EVENT ACTIONS ===
// Standard action names. Game devs CAN also use custom actions — these are the "blessed" ones
// that the dashboard and exports know about out of the box.
export enum CanonicalAction {
    // Auto-tracked by SDK
    SESSION_START = 'session_start',
    TIME_SPENT = 'time_spent',
    DROPOFF_STAGE = 'dropoff_stage',

    // Manual — game dev fires these
    SCREEN_VIEWED = 'screen_viewed',
    INTERACTION_START = 'interaction_start',
    INTERACTION_COMPLETE = 'interaction_complete',
    CTA_CLICK = 'cta_click',
    SHARE_EVENT = 'share_event',
    FORM_SUBMITTED = 'form_submitted',
    AD_CLICK = 'ad_click',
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

// === CORE INTERFACES ===

// A single telemetry event: browser → API → ClickHouse
export interface ITelemetryEvent {
    exp_id: string;                         // Which experience: "acme-quiz-v2"
    session_id: string;                     // Unique per-visitor session
    user_id: string;                        // MANDATORY: Persistent cross-session visitor ID
    event_category: EventCategory;          // Funnel stage: IMPRESSION | INTERACTION | CONVERSION | SYSTEM
    event_action: string;                   // Free-form: "ad_click", "level_complete", anything
    payload: Record<string, unknown>;       // Arbitrary extra data: { score: 85, ad_id: "x" }
    timestamp: number;                      // Unix ms when event occurred in browser
    perf_timing: number;                    // Performance.now() — ms since page load
    visibility_state: string;               // document.visibilityState — "visible" or "hidden"
}

// Config sent from Loader → Experience during handshake
export interface ISehmatConfig {
    exp_id: string;            // Experience identifier
    customer_id: string;       // Customer who embedded this
    api_endpoint: string;      // Where telemetry goes: "https://api.sehmat.io/v1/ingest"
    brand: {                   // Customer branding for the experience
        primary_color: string;
        logo_url: string;
        company_name: string;
    };
    environment: 'production' | 'staging' | 'development';
}

// Wrapper for all postMessage communication
export interface IPostMessage<T = unknown> {
    namespace: string;         // Always "sehmat" — filters out unrelated messages
    type: MessageType;         // Which message this is
    data: T;                   // The payload
    timestamp: number;         // When the message was sent
}

// Resize message data
export interface IResizeData {
    height: number;            // Desired iframe height in pixels
}
