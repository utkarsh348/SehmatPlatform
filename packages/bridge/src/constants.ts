// If experience doesn't fire SEHMAT_INIT within this time, Watchdog kills it.
// 3s is generous — well-built experience loads in <500ms, but accounts for slow networks.
export const WATCHDOG_TIMEOUT_MS = 3000;

// How often experience sends "I'm still alive" heartbeat.
// 1s is frequent enough to detect crashes quickly but doesn't spam.
export const HEARTBEAT_INTERVAL_MS = 1000;

// Namespace prefix for all postMessage events.
// Distinguishes Sehmat messages from any other postMessage traffic on the host page.
export const MESSAGE_NAMESPACE = 'sehmat';

// Telemetry batching config.
// Sends up to 10 events at once, OR flushes every 2 seconds — whichever comes first.
export const BATCH_SIZE = 10;
export const BATCH_FLUSH_INTERVAL_MS = 2000;

// API paths
export const INGEST_PATH = '/v1/ingest';

// === SECURITY CONSTANTS ===
export const MAX_BATCH_SIZE = 50;
export const MAX_PAYLOAD_BYTES = 10_000; // 10KB per event payload
export const RATE_LIMIT_PER_KEY = 500;   // requests per minute
export const RATE_LIMIT_PER_IP = 30;     // requests per minute
export const RATE_LIMIT_WINDOW_SEC = 60;
