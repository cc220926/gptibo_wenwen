-- A NULL status is an order or a legacy outcome with no reliable failure reason.
ALTER TABLE conversion_outcomes ADD COLUMN verification_status INTEGER
  CHECK (verification_status IS NULL OR (order_id IS NULL AND verification_status BETWEEN 400 AND 599));
