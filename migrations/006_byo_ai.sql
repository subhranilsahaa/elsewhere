-- Add Google identity support without linking to existing password accounts.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS google_sub text UNIQUE;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS google_email text;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS preferred_ai text NOT NULL DEFAULT 'gemini' CHECK (preferred_ai IN ('gemini','groq'));
CREATE TABLE IF NOT EXISTS app_user_ai_keys (
 user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK(provider IN ('gemini','groq')),
 encrypted_key text NOT NULL,
 model text NOT NULL,
 available_models jsonb NOT NULL CHECK(jsonb_typeof(available_models)='array'),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,provider)
);
ALTER TABLE characters ADD COLUMN IF NOT EXISTS private_owner_id uuid REFERENCES app_users(id);
ALTER TABLE characters ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE characters ADD CONSTRAINT private_character_visibility CHECK(private_owner_id IS NULL OR visibility='draft');
CREATE INDEX IF NOT EXISTS characters_private_owner ON characters(private_owner_id) WHERE private_owner_id IS NOT NULL;
