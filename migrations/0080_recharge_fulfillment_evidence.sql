-- Keep the original order's verified result separate from historical tasks.
-- A missing retry flag on legacy orders must not suppress a first submission.
ALTER TABLE recharge_orders ADD COLUMN fulfillment_succeeded_at INTEGER;
ALTER TABLE recharge_orders ADD COLUMN order_retry_blocked INTEGER NOT NULL DEFAULT 0
  CHECK(order_retry_blocked IN (0,1));
