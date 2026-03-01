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
