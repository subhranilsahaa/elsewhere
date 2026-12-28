-- Widen the existing checks without modifying any personal keys or account data.
ALTER TABLE app_users DROP CONSTRAINT app_users_preferred_ai_check, ADD CONSTRAINT app_users_preferred_ai_check CHECK (preferred_ai IN ('gemini','groq','openrouter'));
ALTER TABLE app_user_ai_keys DROP CONSTRAINT app_user_ai_keys_provider_check, ADD CONSTRAINT app_user_ai_keys_provider_check CHECK (provider IN ('gemini','groq','openrouter'));
