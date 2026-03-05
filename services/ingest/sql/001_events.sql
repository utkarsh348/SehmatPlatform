-- ClickHouse analytics table for all telemetry events.
-- EXTENSIBLE: event_category + event_action are both strings — add new event types
-- without schema migrations. Query new actions: WHERE event_action = 'new_action'

CREATE TABLE IF NOT EXISTS sehmat_events (
  -- Core event data
  event_id          UUID DEFAULT generateUUIDv4(),
  exp_id            String,                          -- Which experience
  customer_id       String,                          -- Which customer
  session_id        String,                          -- Unique per-visitor session
  user_id           String,                          -- MANDATORY: Persistent cross-session visitor ID
  event_category    LowCardinality(String),          -- IMPRESSION | INTERACTION | CONVERSION | SYSTEM
  event_action      String,                          -- Free-form: ad_click, level_complete, etc.
  payload           String,                          -- JSON string — queryable via JSONExtract
  timestamp         DateTime64(3),                   -- When it happened (ms precision)
  perf_timing_ms    UInt32,                          -- ms since page load
  visibility_state  LowCardinality(String),          -- visible | hidden

  -- GeoIP enrichment (added by Worker)
  country_code      LowCardinality(String),
  region            LowCardinality(String),
  city              String,

  -- Device enrichment (added by Worker)
  device_type       LowCardinality(String),          -- desktop | mobile | tablet
  browser           LowCardinality(String),          -- Chrome | Firefox | Safari
  browser_version   String,
  os                LowCardinality(String),          -- Windows | macOS | Android | iOS

  -- Metadata
  ip_hash           String,                          -- SHA256 of IP (GDPR-safe, not raw IP)
  referrer          String,
  page_url          String,
  ingested_at       DateTime64(3) DEFAULT now64(3)
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)                     -- Monthly partitions for fast time queries
ORDER BY (customer_id, exp_id, timestamp)            -- Optimized for "events for this experience"
TTL toDateTime(timestamp) + INTERVAL 13 MONTH;       -- Auto-delete after 13 months (DateTime for TTL)
