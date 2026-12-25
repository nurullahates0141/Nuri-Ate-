CREATE TABLE IF NOT EXISTS rosters (
  sync_key TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  payload TEXT NOT NULL
);
