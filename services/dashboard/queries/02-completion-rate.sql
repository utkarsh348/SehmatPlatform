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
