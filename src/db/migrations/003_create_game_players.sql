CREATE TABLE IF NOT EXISTS game_players (
  id           UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id      UUID    NOT NULL
               REFERENCES games(id) ON DELETE CASCADE,
  user_id      UUID    NOT NULL
               REFERENCES users(id) ON DELETE CASCADE,
  final_score  INTEGER NOT NULL DEFAULT 0
               CHECK (final_score >= 0),
  rank         INTEGER CHECK (rank BETWEEN 1 AND 4),
  shot_moon    BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (game_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_gp_user ON game_players(user_id);
CREATE INDEX IF NOT EXISTS idx_gp_game ON game_players(game_id);
