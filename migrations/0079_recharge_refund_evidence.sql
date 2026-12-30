-- The same refund can be confirmed by an application GET, a signed receipt,
-- or both. Only distinct, known upstream IDs contribute to the lower bound.
-- Never add the order's own cumulative amount to this bound.
DROP TRIGGER recharge_receipt_freeze;
DROP TRIGGER recharge_receipt_keep_hold;
DROP VIEW recharge_receipt_totals;

CREATE INDEX recharge_completed_refunds ON recharge_refunds(order_id,remote_id)
  WHERE status='succeeded' AND remote_id IS NOT NULL;
CREATE INDEX recharge_unconfirmed_receipts ON recharge_refund_receipts(account,remote_order_id)
  WHERE status IN ('pending','stopped') AND type IN ('full','partial');

CREATE VIEW recharge_receipt_totals AS
SELECT t.account,t.remote_id AS remote_order_id,
  COALESCE((SELECT SUM(r.amount_cents) FROM recharge_refund_receipts r
    WHERE r.account=t.account AND r.remote_order_id=t.remote_id
      AND r.status='succeeded' AND r.type='price_adjustment'),0) AS adjustments,
  COALESCE((SELECT SUM(r.amount_cents) FROM recharge_refund_receipts r
    WHERE r.account=t.account AND r.remote_order_id=t.remote_id
      AND r.status='succeeded' AND r.type IN ('full','partial')),0)
  + COALESCE((SELECT SUM(c.approved_cents) FROM recharge_refunds f
    JOIN refund_cases c ON c.id=f.case_id AND c.order_id=f.order_id
    WHERE f.order_id=t.order_id AND f.status='succeeded' AND f.remote_id IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM recharge_refund_receipts r
        WHERE r.account=t.account AND r.remote_order_id=t.remote_id
          AND r.refund_id=f.remote_id AND r.status='succeeded')),0) AS ordinary,
  EXISTS(SELECT 1 FROM recharge_refund_receipts r
    WHERE r.account=t.account AND r.remote_order_id=t.remote_id
      AND r.status IN ('pending','stopped') AND r.type IN ('full','partial')
      AND NOT EXISTS(SELECT 1 FROM recharge_refunds f
        WHERE f.order_id=t.order_id AND f.remote_id=r.refund_id AND f.status='succeeded')) AS pending_ordinary
FROM recharge_orders t WHERE t.remote_id IS NOT NULL;

-- A signed ordinary refund notice can freeze funds, never book money. A
-- stopped receipt cannot keep a fully returned and accounted order on hold.
CREATE VIEW recharge_refund_holds AS
SELECT t.order_id FROM recharge_orders t JOIN orders o ON o.id=t.order_id
JOIN recharge_receipt_totals a ON a.account=t.account AND a.remote_order_id=t.remote_id
WHERE a.ordinary>t.refunded_cents OR (a.pending_ordinary AND NOT (
  t.payment_status='refunded' AND t.verified_at IS NOT NULL AND t.refunded_cents>0
  AND t.refunded_cents=o.refunded_cents AND t.refunded_cents+t.price_adjustment_cents=o.price_cents));

CREATE TRIGGER recharge_receipt_freeze_insert AFTER INSERT ON recharge_refund_receipts
WHEN NEW.type IN ('full','partial')
BEGIN
  UPDATE recharge_orders SET financial_hold=1
  WHERE account=NEW.account AND remote_id=NEW.remote_order_id
    AND EXISTS(SELECT 1 FROM recharge_refund_holds h WHERE h.order_id=recharge_orders.order_id);
END;

CREATE TRIGGER recharge_receipt_freeze AFTER UPDATE OF status,type ON recharge_refund_receipts
WHEN NEW.type IN ('full','partial')
BEGIN
  -- If the refund resource itself stops, spend the signed wake-up on the
  -- original order once. Successful receipts already have their own trigger.
  UPDATE recharge_orders SET financial_hold=1,
    notify_version=notify_version+(OLD.status='pending' AND NEW.status='stopped'),
    updated_at=CASE WHEN OLD.status='pending' AND NEW.status='stopped' THEN 0 ELSE updated_at END
  WHERE account=NEW.account AND remote_id=NEW.remote_order_id
    AND EXISTS(SELECT 1 FROM recharge_refund_holds h WHERE h.order_id=recharge_orders.order_id);
END;

CREATE TRIGGER recharge_application_freeze AFTER UPDATE OF status,remote_id ON recharge_refunds
WHEN NEW.status='succeeded' AND NEW.remote_id IS NOT NULL
BEGIN
  UPDATE recharge_orders SET financial_hold=1 WHERE order_id=NEW.order_id
    AND EXISTS(SELECT 1 FROM recharge_refund_holds h WHERE h.order_id=NEW.order_id);
END;

CREATE TRIGGER recharge_receipt_keep_hold AFTER UPDATE OF financial_hold ON recharge_orders
WHEN NEW.financial_hold=0 AND EXISTS(SELECT 1 FROM recharge_refund_holds WHERE order_id=NEW.order_id)
BEGIN
  UPDATE recharge_orders SET financial_hold=1 WHERE order_id=NEW.order_id;
END;

-- Upgrade existing databases without releasing unrelated holds.
UPDATE recharge_orders SET financial_hold=1 WHERE financial_hold=0
  AND order_id IN (SELECT order_id FROM recharge_refund_holds);
