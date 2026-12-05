PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

-- Observed entity + OpenTelemetry-style resource attributes
CREATE TABLE targets (
  id                BLOB PRIMARY KEY,
  kind              TEXT NOT NULL,               -- e.g. 'host', 'microvm', 'network'
  name              TEXT NOT NULL,
  attributes        TEXT NOT NULL DEFAULT '{}',  -- canonical JSON, e.g. {"os":"nixos","arch":"x86_64"}
  ephemeral         INTEGER NOT NULL DEFAULT 0   -- 1 for short-lived microVMs
) STRICT;

-- Unique metric stream within a target + OpenTelemetry-style metric/data-point attributes
CREATE TABLE series (
  id                INTEGER PRIMARY KEY,
  target_id         BLOB NOT NULL REFERENCES targets(id) ON DELETE CASCADE,
  metric            TEXT NOT NULL,               -- e.g. 'net.rx_bytes_total', 'fs.used_bytes'
  attributes        TEXT NOT NULL DEFAULT '{}'   -- canonical JSON, e.g. {"iface":"eth0"} or {}
) STRICT;

CREATE UNIQUE INDEX idx_series_lookup
  ON series (target_id, metric, attributes);

-- Raw time-series observations
CREATE TABLE samples (
  series_id         INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  ts                INTEGER NOT NULL,            -- unix epoch seconds
  value             REAL NOT NULL,
  PRIMARY KEY (series_id, ts)
) STRICT, WITHOUT ROWID;
