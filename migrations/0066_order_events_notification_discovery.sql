-- Match the notification predicates used by the deployed Worker.
CREATE INDEX IF NOT EXISTS order_events_notification_discovery ON order_events(created_at,id)
  WHERE action='payment-confirmed'
     OR (action='recharge-status' AND to_status IN ('success','failed'))
     OR (action='platform-fulfillment-completed' AND to_status='success');
