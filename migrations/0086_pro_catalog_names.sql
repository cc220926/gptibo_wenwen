-- Only rename the live catalog. Orders, invoices and settlements retain their original snapshots.
WITH tiers(id, name) AS (VALUES
  ('pro-5x', 'Pro 10X'), ('pro-20x', 'Pro 20X'), ('pro-25x', 'Pro 50X')
)
UPDATE catalog_plans
SET name = tiers.name, version = catalog_plans.version + 1, updated_at = unixepoch() * 1000
FROM tiers
WHERE catalog_plans.product_id = 'chatgpt' AND catalog_plans.id = tiers.id AND catalog_plans.name <> tiers.name;
