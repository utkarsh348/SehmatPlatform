# Phase 10: Analytics Dashboard

> **Context:** Read `plans/MASTER_PLAN.md` for full system context.
> **Depends on:** Phase 4 (ClickHouse), Phase 7 (canonical events), Phase 9 (exports)
> **Estimated effort:** 3–4 hours

## Goal

Deploy a **Metabase** instance (MVP dashboard) connected to ClickHouse with **5 pre-built dashboards** covering the core metrics: engagement rate, completion rate, time spent, drop-off funnel, and CTA conversion.

## MVP Approach: Metabase

Metabase is free, open-source, connects natively to ClickHouse, and produces production-quality dashboards. One Docker container, zero code.

## Files to Create/Modify

---

### Step 1: Add Metabase to Docker Compose

**File: `docker-compose.yml` [MODIFY]**

Add the Metabase service:

```yaml
services:
  # ... existing services (ingest-api, ingest-worker, redis, clickhouse) ...

  dashboard:
    image: metabase/metabase:latest
    ports: ["3000:3000"]
    environment:
      - MB_DB_TYPE=h2
      - MB_DB_FILE=/metabase-data/metabase.db
    volumes:
      - metabase_data:/metabase-data
    depends_on: [clickhouse]

volumes:
  redis_data:
  clickhouse_data:
  metabase_data:    # NEW
```

---

### Step 2: Create Dashboard Query Definitions

**File: `services/dashboard/queries/01-engagement-rate.sql` [NEW]**

```sql
-- Engagement Rate: sessions with ≥1 interaction / total sessions
-- Grouped by day and experience

SELECT
  toDate(timestamp) AS day,
  exp_id,
  uniq(session_id) AS total_sessions,
  uniqIf(session_id, event_action = 'interaction_start') AS engaged_sessions,
  round(engaged_sessions / total_sessions * 100, 1) AS engagement_rate_pct
FROM sehmat_events
WHERE timestamp >= today() - 30
  AND customer_id = {{customer_id}}
GROUP BY day, exp_id
ORDER BY day DESC;
```

**File: `services/dashboard/queries/02-completion-rate.sql` [NEW]**

```sql
-- Completion Rate: sessions with interaction_complete / sessions with interaction_start

SELECT
  toDate(timestamp) AS day,
  exp_id,
  uniqIf(session_id, event_action = 'interaction_start') AS started,
  uniqIf(session_id, event_action = 'interaction_complete') AS completed,
  round(completed / started * 100, 1) AS completion_rate_pct
FROM sehmat_events
WHERE timestamp >= today() - 30
  AND customer_id = {{customer_id}}
GROUP BY day, exp_id
ORDER BY day DESC;
```

**File: `services/dashboard/queries/03-time-spent.sql` [NEW]**

```sql
-- Average Time Spent per session

SELECT
  toDate(timestamp) AS day,
  exp_id,
  count() AS time_events,
  round(avg(JSONExtractInt(payload, 'total_ms')) / 1000, 1) AS avg_total_sec,
  round(avg(JSONExtractInt(payload, 'active_ms')) / 1000, 1) AS avg_active_sec
FROM sehmat_events
WHERE event_action = 'time_spent'
  AND timestamp >= today() - 30
  AND customer_id = {{customer_id}}
GROUP BY day, exp_id
ORDER BY day DESC;
```

**File: `services/dashboard/queries/04-dropoff-funnel.sql` [NEW]**

```sql
-- Drop-off Funnel: users at each stage

SELECT
  event_action AS stage,
  uniq(session_id) AS users,
  CASE event_action
    WHEN 'session_start'        THEN 1
    WHEN 'interaction_start'    THEN 2
    WHEN 'interaction_complete' THEN 3
    WHEN 'cta_click'           THEN 4
  END AS stage_order
FROM sehmat_events
WHERE exp_id = {{exp_id}}
  AND customer_id = {{customer_id}}
  AND event_action IN ('session_start', 'interaction_start', 'interaction_complete', 'cta_click')
  AND timestamp >= today() - 30
GROUP BY event_action
ORDER BY stage_order;
```

**File: `services/dashboard/queries/05-cta-conversion.sql` [NEW]**

```sql
-- CTA Conversion Rate: CTA clicks / total sessions, broken down by CTA

SELECT
  toDate(timestamp) AS day,
  exp_id,
  JSONExtractString(payload, 'cta_id') AS cta_id,
  JSONExtractString(payload, 'cta_text') AS cta_text,
  count() AS clicks,
  uniq(session_id) AS unique_clickers
FROM sehmat_events
WHERE event_action = 'cta_click'
  AND timestamp >= today() - 30
  AND customer_id = {{customer_id}}
GROUP BY day, exp_id, cta_id, cta_text
ORDER BY day DESC, clicks DESC;
```

---

### Step 3: Create Setup Guide

**File: `services/dashboard/setup.md` [NEW]**

```markdown
# Metabase Dashboard Setup

## 1. Start Metabase
docker compose up -d dashboard

## 2. Initial Setup
1. Open http://localhost:3000
2. Create admin account
3. Add Database → ClickHouse
   - Host: clickhouse (Docker network name)
   - Port: 8123
   - Database: default
   - No auth needed for local dev

## 3. Create Saved Questions
For each .sql file in this directory:
1. Click "New" → "SQL Query"
2. Paste the SQL
3. Replace {{customer_id}} and {{exp_id}} with filter variables
4. Save with descriptive name

## 4. Create Dashboard
1. Click "New" → "Dashboard"
2. Add all 5 saved questions
3. Add date range filter (linked to all questions)
4. Add customer_id filter
5. Add exp_id filter
6. Save as "Sehmat Analytics"

## 5. Share with Customer
- Metabase supports public sharing links (no login needed)
- Or: create read-only accounts per customer
```

---

### Step 4: Create Summary View Query

**File: `services/dashboard/queries/00-overview.sql` [NEW]**

```sql
-- Overview: key metrics for the last 30 days

SELECT
  exp_id,
  uniq(session_id) AS total_sessions,
  uniqIf(session_id, event_action = 'interaction_start') AS engaged_sessions,
  uniqIf(session_id, event_action = 'interaction_complete') AS completed_sessions,
  uniqIf(session_id, event_action = 'cta_click') AS cta_conversions,
  round(engaged_sessions / total_sessions * 100, 1) AS engagement_pct,
  round(completed_sessions / engaged_sessions * 100, 1) AS completion_pct,
  round(cta_conversions / total_sessions * 100, 1) AS cta_conversion_pct,
  round(avgIf(
    JSONExtractInt(payload, 'active_ms'),
    event_action = 'time_spent'
  ) / 1000, 1) AS avg_active_sec
FROM sehmat_events
WHERE timestamp >= today() - 30
  AND customer_id = {{customer_id}}
GROUP BY exp_id
ORDER BY total_sessions DESC;
```

---

## Verification

```bash
# 1. Start all services including Metabase
docker compose up -d

# 2. Wait for Metabase to initialize (~60 seconds)
curl -s http://localhost:3000/api/health | head -1
# → {"status":"ok"}

# 3. Seed some test data
for action in session_start interaction_start interaction_complete cta_click; do
  curl -X POST http://localhost:3100/v1/ingest \
    -H "Authorization: Bearer test-key" \
    -H "Content-Type: application/json" \
    -d "[{\"exp_id\":\"test-quiz\",\"session_id\":\"sess-001\",\"event_category\":\"INTERACTION\",\"event_action\":\"${action}\",\"payload\":{\"screen\":\"intro\"},\"timestamp\":$(date +%s000)}]"
done

# 4. Verify data is queryable
docker compose exec clickhouse clickhouse-client \
  --query "SELECT event_action, count() FROM sehmat_events GROUP BY event_action"

# 5. Open Metabase → connect to ClickHouse → run queries
# http://localhost:3000
```

## Done Criteria

- [ ] `docker-compose.yml` includes Metabase service
- [ ] 6 SQL query files created in `services/dashboard/queries/`
- [ ] Setup guide written at `services/dashboard/setup.md`
- [ ] Metabase starts and connects to ClickHouse
- [ ] All 5 metric queries return data when test events exist
- [ ] Overview query produces single-row summary per experience
- [ ] Funnel query shows correct stage ordering
