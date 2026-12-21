-- Store only a local reason code, never an upstream message or an account identifier.
ALTER TABLE recharge_redemptions ADD COLUMN issue_code TEXT
  CHECK (issue_code IS NULL OR issue_code IN ('ios_subscription', 'active_subscription'));

-- Keep the once-per-minute refund check limited to unmatched platform refunds.
CREATE INDEX recharge_external_refund_due ON recharge_orders(updated_at, order_id)
  WHERE financial_hold=1 AND refunded_cents>0 AND collection_mode='platform_collect';
