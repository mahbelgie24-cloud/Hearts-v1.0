/**
 * src/services/user.service.js
 * Data access layer for user identity and game history.
 * All methods are async. All errors propagate to callers.
 */
import { getPool } from '../db/pool.js';

export default class UserService {

  /**
   * Register a new user.
   * @throws {Error} 'USERNAME_TAKEN' if username exists
   * @throws {Error} 'INVALID_USERNAME' if format fails DB check
   */
  static async register(username, displayName, passwordHash, email = null) {
    const pool = getPool();
    try {
      const { rows } = await pool.query(
        `INSERT INTO users (username, display_name, password_hash, email, password_changed_at, requires_password_reset)
         VALUES ($1, $2, $3, $4, NOW(), FALSE)
         RETURNING id, username, display_name, email, requires_password_reset`,
        [username, displayName, passwordHash, email]
      );
      return rows[0];
    } catch (err) {
      if (err.code === '23505') {
        throw new Error('USERNAME_TAKEN');
      }
      if (err.code === '23514') {
        throw new Error('INVALID_FORMAT');
      }
      throw err;
    }
  }

  static async findByEmail(email) {
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT id, username, display_name, email
       FROM users
       WHERE email IS NOT NULL AND LOWER(email) = LOWER($1)
       LIMIT 1`,
      [email]
    );
    return rows[0] || null;
  }

  /**
   * Find user by username (case-insensitive).
   * @returns {object|null} user row or null
   */
  static async findByUsername(username) {
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT id, username, display_name, password_hash, requires_password_reset, password_changed_at, last_seen
       FROM users WHERE LOWER(username) = LOWER($1)`,
      [username]
    );
    return rows[0] || null;
  }

  /**
   * Find user by UUID.
   * @returns {object|null}
   */
  static async findById(userId) {
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT id, username, display_name, password_hash, requires_password_reset, password_changed_at, last_seen
       FROM users WHERE id = $1`,
      [userId]
    );
    return rows[0] || null;
  }

  /**
   * Update last_seen to NOW().
   * Fire-and-forget: does not throw.
   */
  static async updateLastSeen(userId) {
    const pool = getPool();
    try {
      await pool.query('UPDATE users SET last_seen = NOW() WHERE id = $1', [userId]);
    } catch (err) {
      console.error(`[UserService] Failed to update lastSeen for ${userId}:`, err.message);
    }
  }

  static async updatePassword(userId, passwordHash) {
    const pool = getPool();
    const { rows } = await pool.query(
      `UPDATE users
       SET password_hash = $2,
           password_changed_at = NOW(),
           requires_password_reset = FALSE
       WHERE id = $1
       RETURNING id, username, display_name, requires_password_reset`,
      [userId, passwordHash]
    );
    return rows[0] || null;
  }

  static async createPasswordResetToken(userId, tokenHash, expiresAt) {
    const pool = getPool();
    const { rows } = await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, token_hash, expires_at, used_at`,
      [userId, tokenHash, expiresAt]
    );
    return rows[0];
  }

  static async resetPasswordWithToken(tokenHash, passwordHash) {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT id, user_id
         FROM password_reset_tokens
         WHERE token_hash = $1
           AND used_at IS NULL
           AND expires_at > NOW()
         LIMIT 1
         FOR UPDATE`,
        [tokenHash]
      );

      const token = rows[0];
      if (!token) {
        await client.query('ROLLBACK');
        return null;
      }

      await client.query(
        `UPDATE users
         SET password_hash = $1,
             password_changed_at = NOW(),
             requires_password_reset = FALSE
         WHERE id = $2`,
        [passwordHash, token.user_id]
      );

      await client.query(
        'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1',
        [token.id]
      );

      await client.query('COMMIT');
      return { userId: token.user_id, tokenId: token.id };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Get stats from player_stats view.
   * @returns stats object with total_games, total_wins, etc.
   */
  static async getStats(userId) {
    const pool = getPool();
    const { rows } = await pool.query(
      'SELECT total_games, total_wins, win_rate_pct, moon_shots, avg_score, first_game_at FROM player_stats WHERE user_id = $1',
      [userId]
    );
    return rows[0] || { total_games: 0, total_wins: 0, win_rate_pct: 0, moon_shots: 0, avg_score: 0, first_game_at: null };
  }

  /**
   * Record a completed game.
   * Creates game row + game_players rows in one transaction.
   *
   * @param {string} roomId
   * @param {Array}  players - [{ userId, finalScore, rank, shotMoon }]
   *                           Only include human players (skip bots)
   * @param {Date}   endedAt
   * @param {number} rounds  - number of rounds played
   * @returns {{ gameId: string }}
   */
  static async recordGame(roomId, players, endedAt, rounds = 0) {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const { rows: gameRows } = await client.query(
        'INSERT INTO games (room_id, status, ended_at, rounds) VALUES ($1, $2, $3, $4) RETURNING id',
        [roomId, 'finished', endedAt, rounds]
      );
      const gameId = gameRows[0].id;

      for (const player of players) {
        await client.query(
          'INSERT INTO game_players (game_id, user_id, final_score, rank, shot_moon) VALUES ($1, $2, $3, $4, $5)',
          [gameId, player.userId, player.finalScore, player.rank, player.shotMoon]
        );
      }

      await client.query('COMMIT');
      return { gameId };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Get game history for a user.
   * @param {string} userId
   * @param {number} limit default 20
   * @returns Array of game records with scores and ranks
   */
  static async getGameHistory(userId, { page = 1, limit = 20 } = {}) {
    const pool = getPool();
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const offset = (safePage - 1) * safeLimit;
    const { rows } = await pool.query(
      `SELECT
         g.id,
         g.ended_at,
         g.rounds,
         g.status,
         gp.final_score,
         gp.rank,
         gp.shot_moon,
         COALESCE(
           JSON_AGG(
             JSON_BUILD_OBJECT(
               'userId', other_gp.user_id,
               'displayName', other_u.display_name,
               'username', other_u.username,
               'finalScore', other_gp.final_score,
               'rank', other_gp.rank,
               'shotMoon', other_gp.shot_moon
             )
             ORDER BY other_gp.rank ASC NULLS LAST
           ) FILTER (WHERE other_gp.user_id IS NOT NULL AND other_gp.user_id <> gp.user_id),
           '[]'::json
         ) AS opponents
       FROM games g
       JOIN game_players gp ON g.id = gp.game_id
       LEFT JOIN game_players other_gp ON other_gp.game_id = g.id
       LEFT JOIN users other_u ON other_u.id = other_gp.user_id
       WHERE gp.user_id = $1
       GROUP BY g.id, g.ended_at, g.rounds, g.status, gp.final_score, gp.rank, gp.shot_moon
       ORDER BY g.ended_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, safeLimit, offset]
    );
    return { page: safePage, limit: safeLimit, records: rows };
  }
}
