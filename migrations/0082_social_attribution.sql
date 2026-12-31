-- Optional first-touch labels expire with the existing visit. No order changes.
ALTER TABLE conversion_visits ADD COLUMN social_platform TEXT;
ALTER TABLE conversion_visits ADD COLUMN social_medium TEXT;
ALTER TABLE conversion_visits ADD COLUMN social_campaign TEXT;
ALTER TABLE conversion_visits ADD COLUMN social_content TEXT;
