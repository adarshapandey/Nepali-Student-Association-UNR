CREATE TABLE IF NOT EXISTS photos (
  key TEXT PRIMARY KEY,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  etag TEXT NOT NULL,
  data TEXT NOT NULL CHECK (length(data) <= 1398104)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS editor_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision TEXT,
  pending TEXT,
  owner TEXT,
  expires_at INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO editor_state (id) VALUES (1);
