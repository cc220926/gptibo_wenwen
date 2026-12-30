-- The supplier funds upgrade credits. Keep ordinary refunds, payout debits and
-- the local order's refunded_cents on their original accounting basis.
ALTER TABLE recharge_orders ADD COLUMN price_adjustment_cents INTEGER NOT NULL DEFAULT 0
  CHECK(price_adjustment_cents >= 0);

-- A duplicate-refund conflict is not permission to send the application again.
ALTER TABLE recharge_refunds ADD COLUMN existing_refund_id TEXT;
ALTER TABLE recharge_refunds ADD COLUMN submission_stopped INTEGER NOT NULL DEFAULT 0
  CHECK(submission_stopped IN (0,1));
