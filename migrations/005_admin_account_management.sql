-- Additive: existing accounts stay active; sessions and conversations are unchanged.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS suspended boolean NOT NULL DEFAULT false;
