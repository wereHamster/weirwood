CREATE TABLE target (
  id BLOB PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,

  -- Canonical JSON object
  attributes TEXT NOT NULL DEFAULT '{}',

  ephemeral INTEGER NOT NULL DEFAULT 0
) STRICT;


CREATE TABLE series (
  id INTEGER PRIMARY KEY,
  target_id BLOB NOT NULL REFERENCES target (id) ON DELETE CASCADE,
  metric TEXT NOT NULL,

  -- Canonical JSON object, so that equal label sets compare equal in idx_series_lookup
  attributes TEXT NOT NULL DEFAULT '{}'
) STRICT;

CREATE UNIQUE INDEX idx_series_lookup ON series (target_id, metric, attributes);


CREATE TABLE sample (
  series_id INTEGER NOT NULL REFERENCES series (id) ON DELETE CASCADE,

  -- Unix time in seconds
  ts INTEGER NOT NULL,

  value REAL NOT NULL,

  PRIMARY KEY (series_id, ts)
) STRICT;

CREATE INDEX idx_sample_ts ON sample (ts);
