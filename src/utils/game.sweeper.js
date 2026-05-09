/**
 * src/utils/game.sweeper.js
 * 
 * Sweeper that detects and resolves "stalled" games.
 * Runs every 10 seconds.
 * 
 * A game stalls when:
 * - A room:pending:{roomId} key exists for > 8 seconds
 *   (handler delay is 1s, so 8s means the handler died)
 * - The game state still shows 4 cards in currentTrick
 * 
 * The sweeper re-triggers resolution for stalled games.
 */

import GameService from '../services/game.service.js';
import RoomService from '../services/room.service.js';
import { getRedisClient } from '../config/redis.js';
import { runBotTurns } from './bot.runner.js';
import { scheduleRoundAutoAdvance, clearRoundAutoAdvance } from './round.advance.js';

export function startGameSweeper(io, broadcastFn) {
  const SWEEP_INTERVAL_MS = 10_000;  // every 10 seconds
  const STALE_THRESHOLD_MS = 8_000;  // marker older than 8s = stalled

  const timer = setInterval(async () => {
    try {
      await sweep(io, broadcastFn);
    } catch (err) {
      console.error('[Sweeper] Error:', err.message);
    }
  }, SWEEP_INTERVAL_MS);

  console.log('🧹 Game sweeper started (10s interval)');
  return () => clearInterval(timer);
}

async function sweep(io, broadcastFn) {
  const redis = getRedisClient();
  
  // Find all pending resolution markers
  // Pattern: room:pending:*
  const keys = await redis.keys('room:pending:*');
  if (keys.length === 0) return;

  for (const key of keys) {
    const raw = await redis.get(key);
    if (!raw) continue;

    let marker;
    try {
      marker = JSON.parse(raw);
    } catch {
      await redis.del(key);
      continue;
    }
    const ageMs = Date.now() - marker.markedAt;

    // Only act on markers older than threshold (handler is dead)
    if (ageMs < STALE_THRESHOLD_MS) continue;

    const { roomId } = marker;
    console.log(`[Sweeper] Stalled game detected: ${roomId} (${ageMs}ms old)`);

    try {
      // Re-resolve the trick
      let resolvedState = await GameService.resolveTrick(roomId);
      const trickWinnerIndex = resolvedState.turnIndex;
      const trickWinner = resolvedState.players[trickWinnerIndex];
      
      // Remove the marker
      await redis.del(key);

      // Re-broadcast to room
      const room = await RoomService.getRoom(roomId);
      if (room && broadcastFn) {
        if (resolvedState.phase === 'ROUND_END') {
          const sourceScores = resolvedState.roundScores
            || resolvedState.players.map(p => ({ id: p.id, points: p.roundScore || 0 }));
          io.to(roomId).emit('ROUND_ENDED', {
            scores: sourceScores.map(score => ({
              ...score,
              name: resolvedState.players.find(p => p.id === score.id)?.name || score.id
            })),
            shootTheMoon: resolvedState.shootTheMoon || false
          });
          scheduleRoundAutoAdvance(io, roomId, room, broadcastFn, runBotTurns);
        }

        if (resolvedState.phase === 'GAME_OVER') {
          clearRoundAutoAdvance(roomId);
        }

        await broadcastFn(io, roomId, resolvedState, room);
        io.to(roomId).emit('TRICK_RESOLVED', {
          winnerIndex: trickWinnerIndex,
          winnerId: trickWinner?.id,
          winnerName: trickWinner?.name,
          recoveredBySweeper: true  // client can show "reconnected" notice
        });
      }
    } catch (err) {
      console.error(`[Sweeper] Failed to recover room ${roomId}:`, err.message);
    }
  }
}
