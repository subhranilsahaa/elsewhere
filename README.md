# Elsewhere
An original monochrome roleplay prototype.

## Local demo
Requires Node 20+. Run `npm run dev` and open http://localhost:4173. Mock conversations and persona editing are stored in the browser. No API keys are needed. This mode is not real AI or secure admin authentication; use /admin with local-demo solely on localhost.

## Cloudflare
Deploy the isolated Worker with `npx wrangler deploy` using the included config. Static assets are served from public/. Workers AI uses a server-side binding. Do not publish API secrets or override unrelated Workers.

Two demonstration characters are included. The fictional Batman record is a short original illustrative characterization, not an official persona or reproduction of a published script. Gayman is a new fictional superhero. Portraits are generated illustrations.

## Live mode and architecture
The isolated Neon project is initialized with migrations in migrations/ (schema-validation branch first, then production). Set Worker secrets **DATABASE_URL**, **SESSION_SECRET** (at least 32 random bytes), and **ADMIN_KEY** (strong operator-chosen key) in Cloudflare's secret settings. Never commit them. Use the project's pooled PostgreSQL URL. A missing database or session secret returns 503 in deployed mode. Demo mode exists only on the explicitly local development server. A configured DB uses signed, HttpOnly, Secure same-site cookies for anonymous sessions; chats are tied to the browser, not a cross-device account. Admin uses a server-verified key plus an expiring signed admin cookie; it is not a multi-admin identity provider yet. Open /admin for the separate operator login; the public navigation does not expose admin controls. Rotate ADMIN_KEY from Worker settings; remove access by removing that binding. Use a different SESSION_SECRET to invalidate sessions; this makes old anonymous chats inaccessible from browsers.

Worker endpoints use parameterized Neon HTTP queries, server-side authorization, limit checks, version-pinned conversations, request IDs, bounded recent history, and compact older-message context. The memory compactor is extractive, not an extra paid LLM. Character data is not leaked by public discovery endpoints; development fixtures are excluded from the deployed static assets. The Qwen adapter requests streaming through the Workers AI binding (model @cf/qwen/qwen3.8-27b); QWEN_MODEL can override it. It emits only response text, not reasoning deltas. No keys are sent to clients. Quota caps are deliberately conservative (limits on anonymous session, IP hash, and global daily usage). Cloudflare model and plan limits remain authoritative.

The app is an early prototype; anonymous ownership does not sync across devices, no avatar upload, no robust moderation pipeline or formal security audit, and durable memory is a compact extract rather than semantic retrieval. Rate-limit counters need routine expiry cleanup for heavy usage. Rotate keys and verify all auth behavior before opening to a large audience. All production deployment changes must stay scoped to this project.

## Evaluation
Run `npm test` for schema/compiler, bounded context and SSE tests. For live quality experiments set BASE_URL and ADMIN_KEY securely in the environment, then run `node test/evaluate.mjs`. Optionally add `--drift` for 32 turns (watch daily quota and other consumers). Results contain actual outputs and measured latency and estimated tokens; judge fidelity, agency, narrative quality and distinctiveness from the transcripts. No generated score is claimed. The two sample characters and 3 prompt variants are for experiments, not a claim of canon fidelity.

The admin Evaluation Lab exposes quick (3-request), seven-scenario (21-request), and 32-turn continuity experiments with exportable actual transcripts. It shares the project's daily inference cap; check provider usage before large runs. Private test chats snapshot the unsaved persona without altering the active persona of an existing character. New unsaved characters are saved as drafts before private testing. A private test version is marked in provenance. For local browser regression tests, install the Playwright browser with `npx playwright install chromium`, then run `npm run test:ui`; optionally set CHROMIUM_PATH.

See [EVALUATION.md](EVALUATION.md) for observed results from the deployed comparison and 32-turn memory experiment, including the final recall answer, measured latencies, prompt improvements and caveats. The app's global prototype limit resets at midnight UTC.

## Optional laptop inference
See [local/README.md](local/README.md) for Windows setup (LM Studio or llama.cpp), the authenticated outbound bridge, provider switching, and hardware recommendations. Pair the laptop in Admin Studio using a one-time code and the downloadable Windows connector. No Cloudflare secret setup is required. No public port or tunnel is needed. Current cloud mode is preserved when the bridge is disabled.
