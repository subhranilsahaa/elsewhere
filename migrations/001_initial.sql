CREATE TABLE characters (
 id text PRIMARY KEY, slug text UNIQUE NOT NULL, display_name text NOT NULL CHECK(length(display_name) BETWEEN 1 AND 80),
 universe text NOT NULL DEFAULT '', description text NOT NULL DEFAULT '', avatar text NOT NULL DEFAULT '', tag text NOT NULL DEFAULT '',
 visibility text NOT NULL DEFAULT 'draft' CHECK(visibility IN ('draft','published')),
 active_persona_version_id bigint, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE persona_versions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, character_id text NOT NULL REFERENCES characters(id), version integer NOT NULL CHECK(version>0),
 schema_version integer NOT NULL CHECK(schema_version=1), persona jsonb NOT NULL, compiled_prompt text NOT NULL,
 provenance jsonb NOT NULL DEFAULT '{}'::jsonb, created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(character_id,version), UNIQUE(character_id,id)
);
ALTER TABLE characters ADD CONSTRAINT active_persona_for_character FOREIGN KEY (id,active_persona_version_id) REFERENCES persona_versions(character_id,id);
CREATE TABLE admin_users (id text PRIMARY KEY, role text NOT NULL CHECK(role='admin'), created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO admin_users(id,role) VALUES ('operator','admin');
CREATE TABLE conversations (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL, character_id text NOT NULL REFERENCES characters(id), pinned_persona_version_id bigint NOT NULL,
 private_test boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 generation_started_at timestamptz, FOREIGN KEY(character_id,pinned_persona_version_id) REFERENCES persona_versions(character_id,id)
);
CREATE INDEX conversations_owner_updated ON conversations(owner_id,updated_at DESC);
CREATE TABLE messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('user','assistant')), content text NOT NULL CHECK(length(content)<=20000),
 request_id uuid, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(conversation_id,request_id,role)
);
CREATE INDEX messages_conversation_order ON messages(conversation_id,id);
CREATE TABLE conversation_state (
 conversation_id uuid PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE, scene_state jsonb NOT NULL DEFAULT '{}'::jsonb,
 memory_summary text NOT NULL DEFAULT '', relationship_history jsonb NOT NULL DEFAULT '[]'::jsonb, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE rate_limits (bucket text PRIMARY KEY, count integer NOT NULL CHECK(count>=0), expires_at timestamptz NOT NULL);
CREATE INDEX rate_limits_expiry ON rate_limits(expires_at);
