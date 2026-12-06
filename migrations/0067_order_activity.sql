CREATE INDEX orders_activity_recent ON orders(partner_id, created_at DESC)
  WHERE mode='live' AND payment_status='paid' AND is_test=0 AND refunded_cents=0 AND refund_hold=0 AND status<>'cancelled';
