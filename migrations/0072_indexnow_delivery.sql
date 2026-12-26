-- NULL denotes a legacy scan. A failed scan must not be used as proof of delivery.
ALTER TABLE search_publications ADD COLUMN accepted_snapshot TEXT;
ALTER TABLE search_publications ADD COLUMN lease_until INTEGER NOT NULL DEFAULT 0;
