# Elsewhere
An original monochrome roleplay prototype.

## Local demo
Requires Node 20+. Run `npm run dev` and open http://localhost:4173. Mock conversations and persona editing are stored in the browser. No API keys are needed. This mode is not real AI or secure admin authentication.

## Cloudflare
Deploy the isolated Worker with `npx wrangler deploy` using the included config. Static assets are served from public/. Workers AI uses a server-side binding. Do not publish API secrets or override unrelated Workers.

Two demonstration characters are included. The fictional Batman record is a short original illustrative characterization, not an official persona or reproduction of a published script. Gayman is a new fictional superhero. Portraits are generated illustrations.
