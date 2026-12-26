-- Separate from checkout tables. One row per source and event class in each 15-minute window.
CREATE TABLE security_events (
  id TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  last_at INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('login','denied','limited','change','failure')),
  source TEXT NOT NULL CHECK (length(source)=16 AND source NOT GLOB '*[^0-9a-f]*'),
  route TEXT NOT NULL,
  method TEXT NOT NULL,
  status INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','partner','guest','unknown')),
  hits INTEGER NOT NULL DEFAULT 1 CHECK (hits > 0),
  UNIQUE(window_start,kind,source,route,method,status,role)
);
CREATE INDEX security_events_recent ON security_events(last_at DESC, id DESC);
CREATE INDEX security_events_kind ON security_events(kind, last_at DESC, id DESC);
CREATE INDEX security_events_source ON security_events(source, last_at DESC, id DESC);

-- A window's count is frozen before the first send; no email body or customer data.
CREATE TABLE security_alerts (
  window_start INTEGER PRIMARY KEY,
  event_count INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER
);
