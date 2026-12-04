CREATE TABLE partner_domain_pilot (
  partner_id TEXT PRIMARY KEY REFERENCES partners(id),
  hostname TEXT NOT NULL UNIQUE,
  challenge TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('pending_dns','pending_certificate','active')),
  records TEXT NOT NULL DEFAULT '[]',
  checked_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE orders ADD COLUMN storefront_hostname TEXT;
ALTER TABLE customer_login_codes ADD COLUMN storefront_scope TEXT NOT NULL DEFAULT '';
