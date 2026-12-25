PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS auth_pins (
  uuid TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL,
  pin_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_auth_pins_expires_at ON auth_pins(expires_at);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  uuid TEXT NOT NULL,
  username TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_uuid ON auth_sessions(uuid);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires_at ON auth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS auth_issue_limits (
  uuid TEXT PRIMARY KEY NOT NULL,
  last_issued_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_ip_limits (
  ip_hash TEXT PRIMARY KEY NOT NULL,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  blocked_until INTEGER
);
CREATE INDEX IF NOT EXISTS idx_auth_ip_limits_window ON auth_ip_limits(window_started_at);
