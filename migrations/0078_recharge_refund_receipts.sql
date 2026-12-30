-- One signed notification may be redelivered, and several distinct events
-- may name the same refund. The refund belongs to the original API account.
CREATE TABLE recharge_refund_receipts (
  account TEXT NOT NULL,
  refund_id TEXT NOT NULL,
  remote_order_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  type TEXT CHECK(type IN ('full','partial','price_adjustment')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','stopped','legacy','succeeded')),
  merchant_refund_no TEXT,
  amount_cents INTEGER CHECK(amount_cents>0),
  verified_at INTEGER,
  received_at INTEGER NOT NULL,
  next_check_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(account,refund_id),
  UNIQUE(account,event_id),
  FOREIGN KEY(account,event_id) REFERENCES recharge_webhooks(account,event_id),
  CHECK ((status='succeeded' AND type IS NOT NULL AND amount_cents IS NOT NULL AND verified_at IS NOT NULL)
      OR (status<>'succeeded' AND amount_cents IS NULL AND verified_at IS NULL AND merchant_refund_no IS NULL))
);
CREATE INDEX recharge_receipts_due ON recharge_refund_receipts(account,next_check_at,received_at)
  WHERE status='pending';

-- Only wake the original order. Its signed GET owns the cumulative amounts.
-- A legacy response without a type can request that read but proves no amount.
CREATE TRIGGER recharge_receipt_confirmed AFTER UPDATE OF status ON recharge_refund_receipts
WHEN OLD.status='pending' AND NEW.status IN ('succeeded','legacy')
BEGIN
  UPDATE recharge_orders SET notify_version=notify_version+1,updated_at=0
  WHERE account=NEW.account AND remote_id=NEW.remote_order_id;
END;

-- A receipt proves a lower bound, never an increment to the order ledger.
-- Keep ordinary refunds frozen if the order endpoint is behind the receipt.
CREATE INDEX recharge_receipts_order ON recharge_refund_receipts(account,remote_order_id,type)
  WHERE status='succeeded';

CREATE VIEW recharge_receipt_totals AS
SELECT account,remote_order_id,
       SUM(CASE WHEN type='price_adjustment' THEN amount_cents ELSE 0 END) AS adjustments,
       SUM(CASE WHEN type IN ('full','partial') THEN amount_cents ELSE 0 END) AS ordinary
  FROM recharge_refund_receipts WHERE status='succeeded'
  GROUP BY account,remote_order_id;

CREATE TRIGGER recharge_receipt_freeze AFTER UPDATE OF status ON recharge_refund_receipts
WHEN OLD.status='pending' AND NEW.status='succeeded' AND NEW.type IN ('full','partial')
BEGIN
  UPDATE recharge_orders SET financial_hold=1
  WHERE account=NEW.account AND remote_id=NEW.remote_order_id
    AND refunded_cents<(SELECT ordinary FROM recharge_receipt_totals
      WHERE account=NEW.account AND remote_order_id=NEW.remote_order_id);
END;

CREATE TRIGGER recharge_receipt_keep_hold AFTER UPDATE OF financial_hold ON recharge_orders
WHEN NEW.financial_hold=0 AND NEW.refunded_cents<(SELECT ordinary FROM recharge_receipt_totals
  WHERE account=NEW.account AND remote_order_id=NEW.remote_id)
BEGIN
  UPDATE recharge_orders SET financial_hold=1 WHERE order_id=NEW.order_id;
END;
