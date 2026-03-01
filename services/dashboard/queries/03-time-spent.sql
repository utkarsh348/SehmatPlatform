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
