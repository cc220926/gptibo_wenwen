-- Only accepted challenges need storage. Concurrent submissions compete for
-- the same signed nonce, even if they use different order idempotency keys.
CREATE TABLE altcha_redemptions (
  nonce TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX altcha_redemptions_expiry ON altcha_redemptions(expires_at);
