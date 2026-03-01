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
