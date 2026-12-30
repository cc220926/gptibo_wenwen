-- A stop survives the cooldown. An explicit check still respects next_allowed_at.
ALTER TABLE recharge_api_reads ADD COLUMN poll_stop INTEGER NOT NULL DEFAULT 0 CHECK(poll_stop IN (0,1));

-- Only a successfully validated original order can supply a stopped snapshot.
-- A later 429 or unparseable response invalidates this permission to import.
ALTER TABLE recharge_api_reads ADD COLUMN verified_at INTEGER;
