-- This inbox holds references only. The existing outbox owns delivery and retries.
CREATE TABLE order_email_candidates (
  notification_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  source TEXT NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_created_at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  needs_attempt INTEGER NOT NULL,
  refund_case_id TEXT,
  PRIMARY KEY (notification_id,event_id)
);
CREATE INDEX order_email_candidates_due ON order_email_candidates(source,event_created_at,event_id);
CREATE INDEX order_email_candidates_order ON order_email_candidates(order_id);

CREATE VIEW order_email_unqueued_events AS
SELECT e.* FROM (
  SELECT 'order/'||id AS notification_id,id AS event_id,'order' AS source,order_id,created_at AS event_created_at,
    CASE WHEN action='payment-confirmed' THEN 'payment' WHEN to_status='success' THEN 'recharge_success' ELSE 'recharge_failed' END AS kind,
    action='recharge-status' AS needs_attempt,NULL AS refund_case_id
  FROM order_events
  WHERE action='payment-confirmed' OR (action='recharge-status' AND to_status IN ('success','failed'))
     OR (action='platform-fulfillment-completed' AND to_status='success')
  UNION ALL
  SELECT 'refund/'||r.id,e.id,'refund',r.order_id,e.created_at,'refund',0,r.id
  FROM refund_events e JOIN refund_cases r ON r.id=e.case_id WHERE e.status='refunded'
) e JOIN orders o ON o.id=e.order_id
WHERE o.mode='live' AND o.is_test=0 AND o.customer_email IS NOT NULL AND o.customer_email<>''
  AND NOT EXISTS (SELECT 1 FROM order_email_notifications n WHERE n.id=e.notification_id);

CREATE TRIGGER order_email_capture_order AFTER INSERT ON order_events
WHEN NEW.action='payment-confirmed' OR (NEW.action='recharge-status' AND NEW.to_status IN ('success','failed'))
  OR (NEW.action='platform-fulfillment-completed' AND NEW.to_status='success')
BEGIN
  INSERT INTO order_email_candidates SELECT * FROM order_email_unqueued_events
    WHERE source='order' AND event_id=NEW.id ON CONFLICT DO NOTHING;
END;

CREATE TRIGGER order_email_capture_refund AFTER INSERT ON refund_events WHEN NEW.status='refunded'
BEGIN
  INSERT INTO order_email_candidates SELECT * FROM order_email_unqueued_events
    WHERE source='refund' AND event_id=NEW.id ON CONFLICT DO NOTHING;
END;

-- Orders can acquire an email after their event was recorded.
CREATE TRIGGER order_email_recipient_added AFTER UPDATE OF customer_email,mode,is_test ON orders
WHEN NEW.mode='live' AND NEW.is_test=0 AND COALESCE(NEW.customer_email,'')<>''
  AND (OLD.mode<>'live' OR OLD.is_test<>0 OR COALESCE(OLD.customer_email,'')='')
BEGIN
  INSERT INTO order_email_candidates SELECT * FROM order_email_unqueued_events
    WHERE order_id=NEW.id ON CONFLICT DO NOTHING;
END;

CREATE TRIGGER order_email_recipient_removed AFTER UPDATE OF customer_email,mode,is_test ON orders
WHEN OLD.mode='live' AND OLD.is_test=0 AND COALESCE(OLD.customer_email,'')<>''
  AND (NEW.mode<>'live' OR NEW.is_test<>0 OR COALESCE(NEW.customer_email,'')='')
BEGIN
  DELETE FROM order_email_candidates WHERE order_id=NEW.id;
END;

-- A successful outbox insert acknowledges every event for the same logical
-- notification, including repeated refund confirmations. Rollback undoes both.
CREATE TRIGGER order_email_candidate_queued AFTER INSERT ON order_email_notifications
BEGIN
  DELETE FROM order_email_candidates WHERE notification_id=NEW.id;
END;

-- One-time bridge for workers that used the historical scanner. All outbox
-- states, including sent, cancelled and manual review, suppress rediscovery.
INSERT INTO order_email_candidates SELECT * FROM order_email_unqueued_events;
