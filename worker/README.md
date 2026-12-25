# Cloudflare Worker

Entrypoint: `src/index.js`  
Config: `wrangler.toml`  
D1 schema: `migrations/0001_initial.sql`

Required encrypted Worker secrets: `PLUGIN_API_KEY`, `PIN_PEPPER`, `SESSION_PEPPER`, `RATE_LIMIT_PEPPER`.

Required D1 binding: `DB` → database `polskiemc-auth`.

The Worker uses an exact origin allowlist from `APP_ORIGINS` and cookie domain from `COOKIE_DOMAIN`.
