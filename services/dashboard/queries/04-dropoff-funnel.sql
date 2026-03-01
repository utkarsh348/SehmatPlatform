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
