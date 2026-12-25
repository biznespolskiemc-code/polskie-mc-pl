-- POLSKIEMC.PL: publiczne profile, dane tierów, biografie i połączenia Discord.
CREATE TABLE IF NOT EXISTS player_profiles (
  uuid TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (length(bio) <= 50)
);
CREATE INDEX IF NOT EXISTS idx_player_profiles_username ON player_profiles(username COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_player_profiles_last_seen ON player_profiles(last_seen_at DESC);

CREATE TABLE IF NOT EXISTS player_tiers (
  uuid TEXT NOT NULL,
  category_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, category_id),
  CHECK (category_id IN ('mace','breach-swap','rocket-mace','spear-mace','sword','axe','uhc','pot','crystal','minecart','diamond-smp')),
  CHECK (tier IN ('LT6','HT6','LT5','HT5','LT4','HT4','LT3','HT3','LT2','HT2','LT1','HT1'))
);
CREATE INDEX IF NOT EXISTS idx_player_tiers_uuid ON player_tiers(uuid);

CREATE TABLE IF NOT EXISTS discord_links (
  uuid TEXT PRIMARY KEY NOT NULL,
  discord_id TEXT NOT NULL UNIQUE,
  discord_username TEXT NOT NULL,
  discord_global_name TEXT,
  avatar_hash TEXT,
  linked_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS discord_oauth_states (
  state_hash TEXT PRIMARY KEY NOT NULL,
  uuid TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_discord_oauth_states_expires ON discord_oauth_states(expires_at);
