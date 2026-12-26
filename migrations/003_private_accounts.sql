-- Additive: no changes to the existing conversations, messages or personas.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS app_users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 username text UNIQUE NOT NULL CHECK (username ~ '^[a-z0-9_]{3,40}$'),
 password_hash text NOT NULL CHECK (length(password_hash)=60 AND left(password_hash,7)='$2a$12$'),
 auth_version integer NOT NULL DEFAULT 1 CHECK (auth_version>0),
 must_change_password boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS app_sessions (
 token_digest text PRIMARY KEY CHECK (token_digest ~ '^[0-9a-f]{64}$'),
 user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 auth_version integer NOT NULL CHECK (auth_version>0),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_sessions_user ON app_sessions(user_id);
CREATE INDEX IF NOT EXISTS app_sessions_expiry ON app_sessions(expires_at);
