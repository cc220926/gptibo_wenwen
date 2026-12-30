-- A signed event may precede the response to POST /orders and have only the
-- supplier ID. Keep that ID until the verified order binds it to this account.
ALTER TABLE recharge_webhooks ADD COLUMN unbound_order_id TEXT;
CREATE INDEX recharge_webhooks_unbound ON recharge_webhooks(account,unbound_order_id)
  WHERE unbound_order_id IS NOT NULL;

CREATE TRIGGER recharge_bind_notifications AFTER UPDATE OF remote_id ON recharge_orders
WHEN OLD.remote_id IS NULL AND NEW.remote_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM recharge_webhooks WHERE account=NEW.account AND unbound_order_id=NEW.remote_id
)
BEGIN
  -- Coalesce pending events into one verification, respecting the read window.
  UPDATE recharge_orders SET notify_version=notify_version+1,updated_at=0
    WHERE order_id=NEW.order_id;
  UPDATE recharge_webhooks SET unbound_order_id=NULL
    WHERE account=NEW.account AND unbound_order_id=NEW.remote_id;
END;

CREATE INDEX recharge_receipts_order_status
  ON recharge_refund_receipts(account,remote_order_id,status,type);
