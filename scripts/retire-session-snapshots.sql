-- Run only after production RECHARGE_SAVED_CREDENTIALS_ENABLED is false.
-- No credential fields are selected. Active submissions are left for scheduled cleanup.
SELECT COUNT(*) AS copies_before FROM recharge_saved_credentials;
DELETE FROM recharge_saved_credentials
WHERE NOT EXISTS (
  SELECT 1 FROM recharge_orders t
  WHERE t.order_id=recharge_saved_credentials.order_id
    AND t.lease_until>CAST(strftime('%s','now') AS INTEGER)*1000
);
SELECT COUNT(*) AS copies_after,
  COALESCE(SUM(CASE WHEN EXISTS (
    SELECT 1 FROM recharge_orders t
    WHERE t.order_id=s.order_id
      AND t.lease_until>CAST(strftime('%s','now') AS INTEGER)*1000
  ) THEN 1 ELSE 0 END),0) AS active_copies
FROM recharge_saved_credentials s;
