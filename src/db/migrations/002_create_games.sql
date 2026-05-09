CREATE TABLE IF NOT EXISTS games (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id     VARCHAR(100) NOT NULL,
  status      VARCHAR(20)  NOT NULL DEFAULT 'in_progress'
              CHECK (status IN ('in_progress','finished','abandoned')),
  started_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  ended_at    TIMESTAMPTZ,
  rounds      INTEGER      NOT NULL DEFAULT 0,
  CONSTRAINT  chk_ended_after_started
              CHECK (ended_at IS NULL OR ended_at >= started_at)
);

CREATE INDEX IF NOT EXISTS idx_games_room   ON games(room_id);
CREATE INDEX IF NOT EXISTS idx_games_status ON games(status);
