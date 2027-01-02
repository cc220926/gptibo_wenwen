-- PostgreSQL stores can provision these built-in plans after migrations have run.
CREATE FUNCTION set_subscription_plan_name() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.name := CASE NEW.id
        WHEN 'pro-5x' THEN 'Pro 10X'
        WHEN 'pro-20x' THEN 'Pro 20X'
        WHEN 'pro-25x' THEN 'Pro 50X'
    END;
    RETURN NEW;
END;
$$;

CREATE TRIGGER subscription_plan_name BEFORE INSERT OR UPDATE OF id, product_id, name ON catalog_plans
FOR EACH ROW WHEN (NEW.product_id = 'chatgpt' AND NEW.id IN ('pro-5x','pro-20x','pro-25x'))
EXECUTE FUNCTION set_subscription_plan_name();

-- Run the same normalization for catalog rows already present. Historical orders keep their snapshots.
UPDATE catalog_plans SET name = name, version = version + 1, updated_at = now()
WHERE product_id = 'chatgpt' AND id IN ('pro-5x','pro-20x','pro-25x');
