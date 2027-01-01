-- The version changes in the same transaction as public prices and visibility.
-- This lets SEO readers in other Worker isolates reject an older snapshot.
CREATE TABLE public_catalog_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 0
);
INSERT INTO public_catalog_revision(id) VALUES (1);


CREATE TRIGGER public_catalog_catalog_plans_insert AFTER INSERT ON catalog_plans
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_catalog_plans_update AFTER UPDATE ON catalog_plans
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_catalog_plans_delete AFTER DELETE ON catalog_plans
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_platform_product_visibility_insert AFTER INSERT ON platform_product_visibility
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_platform_product_visibility_update AFTER UPDATE ON platform_product_visibility
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_platform_product_visibility_delete AFTER DELETE ON platform_product_visibility
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_service_products_insert AFTER INSERT ON service_products
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_service_products_update AFTER UPDATE ON service_products
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_service_products_delete AFTER DELETE ON service_products
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_muse_plans_insert AFTER INSERT ON muse_plans
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_muse_plans_update AFTER UPDATE ON muse_plans
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_muse_plans_delete AFTER DELETE ON muse_plans
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_stock_insert AFTER INSERT ON cdk_stock
WHEN NEW.state = 'available'
  AND NOT EXISTS (SELECT 1 FROM cdk_stock WHERE plan = NEW.plan AND state = 'available' AND id <> NEW.id)
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_stock_update AFTER UPDATE OF state, plan ON cdk_stock
WHEN (OLD.state = 'available' AND (NEW.state <> 'available' OR OLD.plan <> NEW.plan)
      AND NOT EXISTS (SELECT 1 FROM cdk_stock WHERE plan = OLD.plan AND state = 'available'))
  OR (NEW.state = 'available' AND (OLD.state <> 'available' OR OLD.plan <> NEW.plan)
      AND NOT EXISTS (SELECT 1 FROM cdk_stock WHERE plan = NEW.plan AND state = 'available' AND id <> NEW.id))
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER public_catalog_stock_delete AFTER DELETE ON cdk_stock
WHEN OLD.state = 'available'
  AND NOT EXISTS (SELECT 1 FROM cdk_stock WHERE plan = OLD.plan AND state = 'available')
BEGIN
  UPDATE public_catalog_revision SET revision = revision + 1 WHERE id = 1;
END;
