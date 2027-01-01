CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, -- UTC
  type TEXT NOT NULL CHECK (type IN ('visit', 'click')),
  path TEXT NOT NULL,
  target TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  referrer TEXT,
  ip TEXT, -- apagado após IP_RETENTION_DAYS
  country TEXT,
  region TEXT,
  city TEXT,
  isp TEXT,
  browser TEXT,
  os TEXT,
  device TEXT
);
CREATE INDEX events_ts ON events (ts);
