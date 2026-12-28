-- Disposable CI database only. Verify migration, password account compatibility,
-- Google identity uniqueness, encrypted-key storage, and private ownership constraints.
BEGIN;
INSERT INTO app_users(username,password_hash,must_change_password)
VALUES ('test_legacy',crypt('test-password-only',gen_salt('bf',12)),false);
INSERT INTO app_users(username,password_hash,must_change_password,google_sub,google_email)
VALUES ('g_ci_test',crypt('unreachable-random-password',gen_salt('bf',12)),false,'test-google-subject','example@example.test');
INSERT INTO app_user_ai_keys(user_id,provider,encrypted_key,model,available_models)
SELECT id,'groq','v1.fake.ciphertext','openai/gpt-oss-120b','["openai/gpt-oss-120b"]'::jsonb FROM app_users WHERE username='g_ci_test';
INSERT INTO app_user_ai_keys(user_id,provider,encrypted_key,model,available_models)
SELECT id,'groq','v1.replaced.ciphertext','openai/gpt-oss-20b','["openai/gpt-oss-120b","openai/gpt-oss-20b"]'::jsonb FROM app_users WHERE username='g_ci_test'
ON CONFLICT(user_id,provider) DO UPDATE SET encrypted_key=EXCLUDED.encrypted_key,model=CASE WHEN EXCLUDED.available_models ? app_user_ai_keys.model THEN app_user_ai_keys.model ELSE EXCLUDED.model END,available_models=EXCLUDED.available_models,updated_at=now();
INSERT INTO app_user_ai_keys(user_id,provider,encrypted_key,model,available_models)
SELECT id,'openrouter','v1.openrouter.ciphertext','example/chat:free','["example/chat:free"]'::jsonb FROM app_users WHERE username='g_ci_test';
UPDATE app_users SET preferred_ai='openrouter' WHERE username='g_ci_test';
INSERT INTO characters(id,slug,display_name,visibility,private_owner_id)
SELECT 'personal-test-id','personal-test-id','Test bot','draft',id FROM app_users WHERE username='g_ci_test';
INSERT INTO persona_versions(character_id,version,schema_version,persona,compiled_prompt,created_by)
SELECT 'personal-test-id',COALESCE(max(v.version),0)+1,1,'{}'::jsonb,'test','personal' FROM characters c LEFT JOIN persona_versions v ON v.character_id=c.id WHERE c.id='personal-test-id' GROUP BY c.id;
UPDATE characters SET active_persona_version_id=(SELECT max(id) FROM persona_versions WHERE character_id='personal-test-id') WHERE id='personal-test-id';
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM app_users WHERE username='test_legacy' AND google_sub IS NULL) THEN RAISE EXCEPTION 'Legacy account unavailable'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app_user_ai_keys WHERE model='openai/gpt-oss-120b' AND encrypted_key='v1.replaced.ciphertext') THEN RAISE EXCEPTION 'Key replace failed'; END IF;
 BEGIN
  UPDATE characters SET visibility='published' WHERE id='personal-test-id';
  RAISE EXCEPTION 'Private character could be published';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
  UPDATE app_users SET google_sub='test-google-subject' WHERE username='test_legacy';
  RAISE EXCEPTION 'Google identity not unique';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
END $$;
UPDATE characters SET active_persona_version_id=NULL WHERE id='personal-test-id';
DELETE FROM persona_versions WHERE character_id='personal-test-id';
DELETE FROM characters WHERE id='personal-test-id';
DELETE FROM app_users WHERE username='g_ci_test';
DO $$ BEGIN IF EXISTS(SELECT 1 FROM app_user_ai_keys WHERE encrypted_key IN ('v1.replaced.ciphertext','v1.openrouter.ciphertext')) THEN RAISE EXCEPTION 'Keys not removed'; END IF; END $$;
ROLLBACK;
