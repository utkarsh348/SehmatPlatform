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
