CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username      VARCHAR(20) UNIQUE NOT NULL
                CHECK (
                  length(username) >= 3 AND
                  username ~ '^[a-zA-Z0-9_]+$'
                ),
  display_name  VARCHAR(50) NOT NULL
                CHECK (length(display_name) >= 2),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_username
  ON users (LOWER(username));
