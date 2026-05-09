CREATE OR REPLACE VIEW player_stats AS
SELECT
  u.id                                                AS user_id,
  u.username,
  u.display_name,
  u.last_seen,
  COUNT(DISTINCT gp.game_id)                          AS total_games,
  COUNT(DISTINCT gp.game_id)
    FILTER (WHERE gp.rank = 1)                        AS total_wins,
  ROUND(
    COUNT(DISTINCT gp.game_id) FILTER (WHERE gp.rank = 1)
    ::NUMERIC
    / NULLIF(COUNT(DISTINCT gp.game_id), 0)
    * 100, 1
  )                                                   AS win_rate_pct,
  COUNT(DISTINCT gp.game_id)
    FILTER (WHERE gp.shot_moon = TRUE)                AS moon_shots,
  COALESCE(ROUND(AVG(gp.final_score)::NUMERIC, 1), 0) AS avg_score,
  MIN(gp.joined_at)                                   AS first_game_at
FROM users u
LEFT JOIN game_players gp ON gp.user_id = u.id
GROUP BY u.id, u.username, u.display_name, u.last_seen;
