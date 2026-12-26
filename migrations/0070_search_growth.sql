-- Separate, additive tables. No triggers or changes to checkout records.
CREATE TABLE search_visits (
  id TEXT PRIMARY KEY, source TEXT NOT NULL, landing TEXT NOT NULL,
  started INTEGER NOT NULL, product_seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX search_visits_time ON search_visits(started);
CREATE TABLE search_orders (
  order_id TEXT PRIMARY KEY, visit_id TEXT NOT NULL REFERENCES search_visits(id) ON DELETE CASCADE
);
CREATE INDEX search_orders_visit ON search_orders(visit_id);
CREATE TABLE public_price_history (
  plan TEXT NOT NULL, observed INTEGER NOT NULL, cents INTEGER NOT NULL,
  PRIMARY KEY (plan, observed)
);
CREATE TABLE search_publications (
  site TEXT PRIMARY KEY, snapshot TEXT NOT NULL, pending TEXT NOT NULL,
  attempts INTEGER NOT NULL, retry_at INTEGER NOT NULL, last_status INTEGER, last_sent INTEGER,
  checked INTEGER NOT NULL
);
