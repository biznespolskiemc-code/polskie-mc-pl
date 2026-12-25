# Worker: POLSKIEMC Tier Auth

Root directory in Cloudflare Workers Builds: `worker`.

Deploy command: `npm run deploy`.

The D1 binding is `DB`. Keep the existing PIN/session tables from migration 0001. Apply migration 0002 if it has not already been applied, then apply migration 0003 once in the remote D1 console before deploying Discord login.

Required Worker secrets/variables:
- `PLUGIN_API_KEY` (Secret)
- `PIN_PEPPER` (Secret)
- `SESSION_PEPPER` (Secret)
- `RATE_LIMIT_PEPPER` (Secret)
- `DISCORD_CLIENT_ID` (Variable, after creating the Discord app)
- `DISCORD_CLIENT_SECRET` (Secret, after creating the Discord app)
- `DISCORD_REDIRECT_URI` (Variable; already set in `wrangler.toml`)
