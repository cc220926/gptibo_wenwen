-- Optional storefront telemetry. No triggers on commerce tables and no
-- customer identifiers, credentials, raw referrers, IPs or free-form payloads.
CREATE TABLE conversion_visits (
  shop TEXT NOT NULL,
  visit TEXT NOT NULL,
  started INTEGER NOT NULL,
  device TEXT NOT NULL,
  source TEXT NOT NULL,
  audience TEXT NOT NULL,
  PRIMARY KEY (shop, visit)
);
CREATE INDEX conversion_visits_time ON conversion_visits(started,shop);
CREATE INDEX visitor_days_returning ON visitor_days(shop_id,visitor_hash,day);

CREATE TABLE conversion_events (
  shop TEXT NOT NULL,
  visit TEXT NOT NULL,
  id TEXT NOT NULL,
  observed INTEGER NOT NULL,
  kind TEXT NOT NULL,
  product TEXT,
  plan TEXT,
  cents INTEGER,
  attempt TEXT,
  round INTEGER,
  provider TEXT,
  ms INTEGER,
  PRIMARY KEY (shop, visit, id),
  FOREIGN KEY (shop, visit) REFERENCES conversion_visits(shop, visit) ON DELETE CASCADE
);

-- A server response may precede the browser's first batched event. Match by
-- visit + shop at report time, never by an order id supplied by a beacon.
CREATE TABLE conversion_outcomes (
  id TEXT PRIMARY KEY,
  shop TEXT NOT NULL,
  visit TEXT NOT NULL,
  attempt TEXT NOT NULL,
  observed INTEGER NOT NULL,
  order_id TEXT UNIQUE
);
CREATE INDEX conversion_outcomes_visit ON conversion_outcomes(shop, visit, observed);
CREATE INDEX conversion_outcomes_time ON conversion_outcomes(observed);

-- After the detailed window, keep only shop-day totals without visit or order keys.
CREATE TABLE conversion_daily_totals (
  day TEXT NOT NULL,
  shop TEXT NOT NULL,
  visits INTEGER NOT NULL,
  product INTEGER NOT NULL,
  buy INTEGER NOT NULL,
  opened INTEGER NOT NULL,
  form INTEGER NOT NULL,
  verified INTEGER NOT NULL,
  submitted INTEGER NOT NULL,
  created INTEGER NOT NULL,
  paid INTEGER NOT NULL,
  orders INTEGER NOT NULL,
  paid_orders INTEGER NOT NULL,
  PRIMARY KEY (day, shop)
);
