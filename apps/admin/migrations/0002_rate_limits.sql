CREATE TABLE commission_rate_limits (
  key_hash TEXT NOT NULL,
  window_start TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (key_hash, window_start)
);

CREATE INDEX commission_rate_limits_window_start_idx ON commission_rate_limits(window_start);
