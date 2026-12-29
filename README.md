# Elsewhere
An original monochrome roleplay prototype.

## Local demo
Requires Node 20+. Run `npm run dev` and open http://localhost:4173. Mock conversations and persona editing are stored in the browser. No API keys are needed. This mode is not real AI or secure admin authentication; use /admin with local-demo solely on localhost.

## Cloudflare
Deploy the isolated Worker with `npx wrangler deploy` using the included config. Static assets are served from public/. Workers AI uses a server-side binding. Do not publish API secrets or override unrelated Workers.

Two demonstration characters are included. The fictional Batman record is a short original illustrative characterization, not an official persona or reproduction of a published script. Gayman is a new fictional superhero. Portraits are generated illustrations.

## Live mode and architecture
The isolated Neon project is initialized with migrations in migrations/ (schema-validation branch first, then production). Set Worker secrets **DATABASE_URL**, **SESSION_SECRET** (at least 32 random bytes), and **ADMIN_KEY** (strong operator-chosen key) in Cloudflare's secret settings. Never commit them. Use the project's pooled PostgreSQL URL. A missing database or session secret returns 503 in deployed mode. Demo mode exists only on the explicitly local development server. A configured DB uses signed, HttpOnly, Secure same-site cookies for anonymous sessions; Guest ownership was used in the earlier prototype; this deployment requires an operator-provisioned account or the separate administrator session. Admin uses a server-verified key plus an expiring signed admin cookie, or the explicitly pinned Google operator identity described below. Open /admin for the separate operator login; the public navigation does not expose admin controls. Rotate ADMIN_KEY from Worker settings; remove access by removing that binding. Use a different SESSION_SECRET to invalidate sessions; this makes old anonymous chats inaccessible from browsers.

Worker endpoints use parameterized Neon HTTP queries, server-side authorization, limit checks, version-pinned conversations, request IDs, bounded recent history, and compact older-message context. The memory compactor is extractive, not an extra paid LLM. Character data is not leaked by public discovery endpoints; development fixtures are excluded from the deployed static assets. The Workers AI adapter provides a streaming fallback (default @cf/google/gemma-4-26b-a4b-it); CLOUDFLARE_MODEL can override it. It emits only response text, not reasoning deltas. No keys are sent to clients. Quota caps are deliberately conservative (limits on anonymous session, IP hash, and global daily usage). Cloudflare model and plan limits remain authoritative.

The app is an early prototype; earlier guest ownership does not sync unless a user explicitly imports the chats into an account, no robust moderation pipeline or formal security audit, and durable memory is a compact extract rather than semantic retrieval. Rate-limit counters need routine expiry cleanup for heavy usage. Rotate keys and verify all auth behavior before opening to a large audience. All production deployment changes must stay scoped to this project.

## Evaluation
Run `npm test` for schema/compiler, bounded context and SSE tests. For live quality experiments set BASE_URL and ADMIN_KEY securely in the environment, then run `node test/evaluate.mjs`. Optionally add `--drift` for 32 turns (watch daily quota and other consumers). Results contain actual outputs and measured latency and estimated tokens; judge fidelity, agency, narrative quality and distinctiveness from the transcripts. No generated score is claimed. The two sample characters and 3 prompt variants are for experiments, not a claim of canon fidelity.

The admin Evaluation Lab exposes quick (3-request), seven-scenario (21-request), and 32-turn continuity experiments with exportable actual transcripts. It shares the project's daily inference cap; check provider usage before large runs. Private test chats snapshot the unsaved persona without altering the active persona of an existing character. New unsaved characters are saved as drafts before private testing. A private test version is marked in provenance. For local browser regression tests, install the Playwright browser with `npx playwright install chromium`, then run `npm run test:ui`; optionally set CHROMIUM_PATH.

See [EVALUATION.md](EVALUATION.md) for observed results from the deployed comparison and 32-turn memory experiment, including the final recall answer, measured latencies, prompt improvements and caveats. The app's global prototype limit resets at midnight UTC.

## Optional laptop inference
See [local/README.md](local/README.md) for Windows setup (LM Studio or llama.cpp), the authenticated outbound bridge, provider switching, and hardware recommendations. Pair the laptop in Admin Studio using a one-time code and the downloadable Windows connector. No Cloudflare secret setup is required. No public port or tunnel is needed. Current cloud mode is preserved when the bridge is disabled.

## Private user accounts
Apply `migrations/003_private_accounts.sql` and `migrations/004_optional_password_changes.sql` to the same Neon database (validate on a branch first). Only operator-provisioned users can sign in; there is no public registration. Accounts have stable UUID conversation ownership. Passwords are salted bcrypt cost-12 hashes, not readable credentials. The database stores only hashes of random 30-day session tokens. The separate server-verified admin login remains independent. The Admin Studio **User accounts** panel generates a new password, displays it once, and invalidates existing sessions. Password changes are optional; users can change passwords from the account menu. A password change immediately invalidates previous account sessions. Existing guest chats can be imported with explicit consent at login. The app preserves all previous chats and private admin tests. Never commit the user passwords or password hashes in seed files.
## Groq cloud inference (optional)
In the Elsewhere Worker **Settings → Variables and Secrets**, add an encrypted secret named **GROQ_API_KEY** using an API key generated at https://console.groq.com/keys. Never put it in the browser application or repository. Optionally set a plain environment variable **GROQ_MODEL** (default: `openai/gpt-oss-120b`). GPT-OSS uses low hidden reasoning; Qwen remains selectable. The `CLOUDFLARE_MODEL` fallback is independently configurable.

Cloud mode uses Groq GPT-OSS first if configured, then Gemini Helium, Gemini 3.5 Flash-Lite, Groq Qwen, and Cloudflare. Auto adds the paired laptop as the final fallback. Local-only mode never sends prompts to cloud inference. A primary Gemini attempt with no visible response within 27 seconds can fall back to Flash-Lite, which has a 10-second first-text deadline, leaving time for the subsequent providers. Provider switches happen only before the first response text is streamed; partially streamed responses are never silently regenerated by another provider. Admin Studio displays configuration and has an authenticated **Test Groq** button. The chat header shows the actual provider and model used for a reply.

App quotas are independent: Groq 90 requests per UTC day globally per model, 60 per account and 90 per IP per fallback model (evaluation/test calls count globally); Gemini has model-specific global caps shared with evaluations: 20 requests per UTC day and 5/minute for Helium, 500 requests per UTC day and 15/minute for 3.5 Flash-Lite (actual upstream quotas and reset times are authoritative); existing Cloudflare and laptop quotas remain unchanged. Upstream token, request, and plan limits still apply; the app falls back on a pre-response failure, including an upstream rate-limit response. No additional paid plan is required by the app.

If direct Groq HTTPS requests fail, an optional provider-native Cloudflare AI Gateway connection can be enabled as a pre-response network-failure fallback transport (direct Groq remains preferred). Use a dedicated gateway, turn request/response logging and caching off, keep Standard Workers AI billing, and use an individual gateway Run-only token (not account-wide). Set `GROQ_GATEWAY_URL` to the provider-specific HTTPS chat completion endpoint and `GROQ_GATEWAY_TOKEN` as an encrypted Worker secret. Both must be configured together; the Worker validates the destination and explicitly disables request logging and caching on each request. Requests use the original Groq key rather than Unified Billing; Cloudflare Workers AI remains a separate fallback.

Admin account management: apply `migrations/005_admin_account_management.sql` before deploying. From Admin Studio → User accounts, create accounts with administrator-chosen or generated passwords, change passwords (revoke all existing sessions), suspend and reactivate accounts, or permanently delete an account after typing its exact username. Deletion removes that account and its owned conversations and their child rows; suspension preserves history. Existing accounts default to active. Existing requests already generating may finish after suspension. The UI reveals a newly assigned password only once, and the database keeps bcrypt hashes, not readable passwords.

## Character reply style
All roleplay providers and evaluation variants use a shared strict in-character, concise conversational policy. Characters normally reply in one to three short sentences (sometimes just dialogue), avoid repetitive action beats and mandatory questions, and retain independent motives and the participant's agency. Longer turns are reserved for situations that need them. A 420-completion-token dialogue budget applies to normal replies and evaluations (reasoning-capable models may use a higher total including hidden reasoning); it is a limit, not a target. This changes future generated turns only, without modifying saved personas or conversation history.

### Scene continuity
Every conversation incrementally stores bounded, role-labeled excerpts of consequential events, emotions, conflicts, repairs, possessions and commitments in its existing scene state. Existing conversations rebuild from their latest 500 messages on first use. Clear fictional death and revival stage directions (e.g. “kills you”, “revives you”) are handled as brief non-graphic narrative transitions without an inference call; a confirmed dead character remains silent until a coherent restoration. Ambiguous actions and other scene turns remain model-driven. Explicit sexual roleplay and instructions for real-world harm are not allowed. The reply is validated before character dialogue is displayed; provider/model self-identification is replaced with silence, without retrying refused content. The browser still reveals the approved text letter by letter. Technical provider labels remain visible in the chat header, and sign-in identifies the experience as fictional AI roleplay.

### Admin history and transcript downloads
Admin Studio → User conversations shows registered user profiles, then recently used characters, then each saved chat, newest activity first. Transcripts are read-only, paginated (100 messages at a time), and include an export of all persisted messages as TXT. Admin histories exclude private admin test chats and guest conversations. Regular accounts can download only their own chats from their chat options or conversation list. New chat creates a distinct conversation with the selected character's current active persona, while retaining the previous chat; an admin browsing another user's transcript can start a separate private admin chat, never impersonate the user. Provider-identification guards recover with a short in-character introduction for benign identity questions, preserve confirmed death, and never retry refusals. The browser still types approved output letter by letter. Privacy policy discloses admin review.

## Multi-provider model selection (December 2026)
The live Cloud route defaults to Groq `openai/gpt-oss-120b`, then configured Gemini, then Gemini 3.5 Flash-Lite (unless already selected as the Gemini model), then Groq `qwen/qwen3.8-27b`, and finally Cloudflare `@cf/google/gemma-4-26b-a4b-it`. Existing local modes and private chats are unchanged. Live defaults are declared in `wrangler.jsonc` (`GEMINI_MODEL`, `GROQ_MODEL`, `CLOUDFLARE_MODEL`); edit them there and deploy, or change Worker variables for the current deployment. The legacy QWEN_MODEL variable is honored if CLOUDFLARE_MODEL is absent. GPT-OSS uses low reasoning effort and a 768-token minimum completion budget (including hidden reasoning); reasoning is not displayed. Groq's app-wide daily quota is 90 per selected model, with separate GPT and Qwen session/IP limits. Actual upstream limits are authoritative.

Admin Studio → Evaluation Lab → Model A/B comparison sends the same synthetic prompt and persona variant to two explicitly chosen models. Each result identifies the actual provider/model and is exportable; explicitly chosen models never silently fall back. No existing conversations are loaded for these experiments.

Additional provider configuration:
* Gemini: create a key in a verified unbilled project at https://aistudio.google.com/apikey and add as encrypted Worker secret `GEMINI_API_KEY`. Select Gemini Helium (default; live-tested), Gemini 3.8 Flash, Gemini 4 Hydrogen or Gemini 3.5 Flash-Lite. Your consumer Google AI subscription does not automatically change API project quota. Confirm the project is free-tier eligible; free-tier prompts may be used to improve Google products. Gemini is used in live chats when configured; inform users about free-tier processing and avoid sensitive information. No paid billing setup is required by Elsewhere.
* OpenRouter: create a key at https://openrouter.ai/settings/keys and add as encrypted Worker secret `OPENROUTER_API_KEY`. The selectable free model IDs use zero-price, non-training and ZDR routing constraints. If a free endpoint cannot satisfy those constraints, the experiment fails rather than enabling training or paying. No existing chat is ever automatically routed to OpenRouter.

These providers remain disabled until their corresponding key is set. Never expose keys in frontend code. Provider availability, datasets, limits and terms may change. No additional billing or logging configuration was enabled.

### Custom character avatars
Admin Studio supports JPG, PNG, and WebP uploads up to 12 MB from a device. The browser preserves the complete image and its aspect ratio, removes source metadata by rasterizing it, and encodes a validated JPEG (up to 384 pixels on either side, 32 KB) before saving. Stock portraits are no longer displayed; characters without an upload use their initial. The current avatar is stored in the existing character record; the save/publish controls apply changes, and selecting Default removes the custom image. No database migration, external image host, or storage subscription is required. Uploaded avatars for published characters are public character metadata; do not upload private or sensitive photos. Draft avatars remain admin-only.

## Personal AI / Google sign-in (BYO-AI)

Google-authenticated accounts bring their own Gemini and/or Groq API keys, or connect OpenRouter using one-click PKCE authorization. OpenRouter keys are generated for the individual account, encrypted, and never shown to the browser. Only explicitly zero-priced text chat models ending in :free are available; requests use no-data-collection and zero-data-retention route filters. Free routes may be unavailable under those filters. Users should disable paid default plugins; provider account settings and quotas still apply. The authorization page starts with a $1 optional key spending limit, not a payment. Disconnecting removes the stored key; revoke it at https://openrouter.ai/keys as well.
Existing username/password accounts retain the existing site-wide inference routing.
A personal Google account can create and chat only with its own private characters,
and choose its preferred connected provider and model. Operator-published bots
are reserved for the administrator and administrator-created username accounts.
Previous Google-user shared-bot conversations are retained but hidden and cannot
be opened or continued; no data is deleted. If that provider
fails before a reply begins, only another connected personal provider can be used.
No operator-owned keys, local models, gateway, or Workers AI binding are available
to personal requests. Provider quota and optional billing are the user's responsibility.

### Deployment prerequisites

1. Apply `migrations/006_byo_ai.sql` to a validation database, test, then apply to the
   Elsewhere production database **before** deploying the new Worker. Existing
   password accounts, characters, and conversations are preserved.
2. In Google Cloud Console's Google Auth Platform, create an External OAuth Web
   application for Elsewhere, configure the consent screen and support contact,
   and register this exact authorized redirect URI:
   `https://elsewhere.subhranilsaha.workers.dev/api/auth/google/callback`.
   Only the `openid email` scopes are requested. If the consent app is in testing
   mode, add authorized testers; publish when ready for wider access. Google may
   require a verified domain or additional branding setup.
3. In Elsewhere's Cloudflare Worker Settings → Variables and Secrets, add
   `GOOGLE_CLIENT_ID` and the encrypted secret `GOOGLE_CLIENT_SECRET`.
   Prefer an independent random 32-byte-or-longer encrypted
   `BYO_AI_ENCRYPTION_KEY` secret before any user connects a key. Without it,
   a purpose-specific HKDF key is derived from `SESSION_SECRET`. **Do not rotate
   the credential encryption secret without migrating existing ciphertext; users
   will otherwise need to reconnect their API keys.** No secret belongs in Git
   or the browser.
4. Deploy, verify Google sign-in and sign-out with a test identity, then connect
   a test provider key from [Google AI Studio](https://aistudio.google.com/apikey)
   or [Groq Console](https://console.groq.com/keys). The key is verified against
   the provider's model catalog and AES-GCM encrypted before saving. A Google
   AI subscription or Google sign-in itself does not supply Gemini API quota.
   Only models supported by the existing inference adapter are offered.
5. Verify users cannot access each other's private characters/chats, the admin
   studio/history cannot read Google-user private characters or chats, and
   provider errors cannot trigger shared inference. The admin can suspend/delete
   Google accounts; account deletion removes owned chats, bots, and keys.

Native Android Google sign-in uses the existing web OAuth client and HTTPS callback.
The phone generates a one-time proof, the browser returns an encrypted three-minute
ticket, and the app exchanges the ticket and verifier for its own session. The ticket
is atomically single-use; the browser return link contains no session or Google token.
The website browser session is independent. Existing password sign-in remains intact.
My AI setup and private-character editing remain on the website; refresh the app
after managing them. No OAuth client secret is embedded in the app.


## Elsewhere Help and rights notice

The separate Help assistant is available on username/Google login, My AI and the sidebar (also native Android). It uses only the operator's Groq GPT-OSS 20B or Gemini Flash-Lite credentials, never the user's BYO-AI keys. It receives a short bounded support context with no account data, roleplay history or tools. Recognizable credential formats are rejected before inference; never enter any sensitive credentials in support. It does not persist help messages in the conversation database. Rate guards limit support to 3 guest or 10 signed-in questions per day, 12 per IP, 5 per minute globally and 40 per day globally, in addition to shared model limits. This may be adjusted by a future code deploy. The static setup guide is available even if AI quota is exhausted.

The independent fan-content/copyright notice is available at /rights.html. It explains the unofficial nature of the experience, ownership, authorized uploads and reporting concerns without promising immunity from rights claims.

### Optional Google administrator

In Cloudflare Worker Settings → Variables and Secrets, configure **GOOGLE_ADMIN_IDENTITY**
as an encrypted secret containing a JSON object with `email` and `subjectSha256`.
Use the exact previously verified Google email and the SHA-256 digest (64 lowercase
hex characters) of its immutable `app_users.google_sub` from the production database.
Both must match a valid, active account session. Do not commit the actual value or
accept these fields from a client. No migration is required. The administrator uses
the operator's inference routes and has the same Studio access as the existing
admin-key login. Other Google accounts retain personal-only permissions and provider
quota. Removing this secret revokes the Google role without deleting the account.
The existing admin key remains a recovery method. Signing out of Google administrator
mode ends the account session, including on Android. Account-owned chat history is
separate from legacy guest/admin-key browser chats; no automatic ownership transfer
takes place.
