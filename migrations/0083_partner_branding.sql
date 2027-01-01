CREATE TABLE partner_branding (
  partner_id TEXT PRIMARY KEY REFERENCES partners(id),
  name TEXT NOT NULL CHECK(length(name) <= 32),
  logo TEXT NOT NULL CHECK(length(logo) <= 350000),
  page_title TEXT NOT NULL CHECK(length(page_title) <= 80),
  description TEXT NOT NULL CHECK(length(description) <= 200),
  version INTEGER NOT NULL CHECK(version > 0),
  change_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
