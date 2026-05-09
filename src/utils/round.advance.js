import GameService from '../services/game.service.js';
import RoomService from '../services/room.service.js';

const ROUND_ADVANCE_DELAY_MS = 60_000;
const timers = new Map();

export function scheduleRoundAutoAdvance(io, roomId, room, broadcastFn, runBotTurnsFn) {
  clearRoundAutoAdvance(roomId);

  const timer = setTimeout(async () => {
    timers.delete(roomId);
    try {
      console.log(`[RoundAdvance] Auto-advancing room ${roomId} after timeout`);
      const latestRoom = await RoomService.getRoom(roomId);
      if (!latestRoom || latestRoom.status !== 'in_progress') return;

      const nextState = await GameService.nextRound(roomId);
      if (nextState.phase === 'ROUND_END' || nextState.phase === 'GAME_OVER') return;

      await broadcastFn(io, roomId, nextState, latestRoom);
      if (nextState.phase === 'PLAYING' && typeof runBotTurnsFn === 'function') {
        await runBotTurnsFn(io, roomId, nextState, latestRoom, latestRoom.settings?.botDifficulty);
      }
    } catch (err) {
      console.error(`[RoundAdvance] Failed to auto-advance room ${roomId}:`, err.message);
    }
  }, ROUND_ADVANCE_DELAY_MS);

  timers.set(roomId, timer);
  return timer;
}

export function clearRoundAutoAdvance(roomId) {
  const timer = timers.get(roomId);
  if (timer) {
    clearTimeout(timer);
    timers.delete(roomId);
  }
}

export function clearAllRoundAutoAdvanceTimers() {
  for (const timer of timers.values()) {
    clearTimeout(timer);
  }
  timers.clear();
}

export function getRoundAutoAdvanceTimerCount() {
  return timers.size;
}
