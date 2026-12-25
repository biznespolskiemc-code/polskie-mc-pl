-- One-time OAuth state for signing in with a Discord account already linked to Minecraft.
CREATE TABLE IF NOT EXISTS auth_discord_login_states (
  state_hash TEXT PRIMARY KEY NOT NULL,
  code_verifier TEXT NOT NULL,
  return_to TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_auth_discord_login_states_expires
  ON auth_discord_login_states(expires_at);
