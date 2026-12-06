ALTER TABLE platform_marketing_metric ADD COLUMN legacy_base_count INTEGER
  CHECK(legacy_base_count IS NULL OR legacy_base_count >= 0);
