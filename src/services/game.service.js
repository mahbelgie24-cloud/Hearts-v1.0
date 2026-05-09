/**
 * src/services/game.service.js
 */
import { getRedisClient } from '../config/redis.js';
import { withLock } from '../utils/lock.js';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const HeartsGameEngine = require('../../hearts-core/HeartsGameEngine');
const LOCK_RETRY_DELAYS_MS = [25, 50, 100, 200];

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function withRoomLockRetry(lockKey, action) {
  for (let attempt = 0; attempt <= LOCK_RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await withLock(lockKey, action);
    } catch (err) {
      const isContention = String(err?.message || '').startsWith('LOCK_CONTENTION');
      if (!isContention || attempt === LOCK_RETRY_DELAYS_MS.length) {
        throw err;
      }
      await delay(LOCK_RETRY_DELAYS_MS[attempt]);
    }
  }
}

export default class GameService {
  static async performAction(roomId, playerId, actionType, payload) {
    const lockKey = `lock:room:${roomId}`;
    const stateKey = `room:state:${roomId}`;
    const redis = getRedisClient();

    return await withRoomLockRetry(lockKey, async () => {
      const rawState = await redis.get(stateKey);
      if (!rawState) throw new Error('Game state not found');
      
      const state = JSON.parse(rawState);
      if (payload.sequenceId !== undefined && payload.sequenceId < state.sequenceId) {
        return { state, trickComplete: state.currentTrick?.length === 4 };
      }

      const engine = new HeartsGameEngine();
      engine.loadState(state);

      if (actionType === 'PLAY_CARD') {
        engine.playCard(playerId, payload.card);
      } else if (actionType === 'PASS_CARDS') {
        engine.passCards(playerId, payload.cards);
      }

      const newState = engine.getState();
      const trickComplete = newState.currentTrick?.length === 4;

      await redis.set(stateKey, JSON.stringify(newState));

      if (trickComplete) {
        await redis.set(
          `room:pending:${roomId}`,
          JSON.stringify({ 
            type: 'RESOLVE_TRICK', 
            roomId, 
            markedAt: Date.now() 
          }),
          { EX: 60 } // auto-expire after 60s as safety cleanup
        );
      }

      return { state: newState, trickComplete };
    });
  }

  static async getFullState(roomId) {
    const redis = getRedisClient();
    const rawState = await redis.get(`room:state:${roomId}`);
    return rawState ? JSON.parse(rawState) : null;
  }

  static async initializeGame(roomId, players) {
    try {
      console.log(`[Service] Initializing room: ${roomId}`);
      const stateKey = `room:state:${roomId}`;
      const redis = getRedisClient();
      
      const engine = new HeartsGameEngine(Date.now());
      const initialState = engine.initializeGame(players);
      
      await redis.set(stateKey, JSON.stringify(initialState));
      return initialState;
    } catch (err) {
      console.error(`[Service] Fatal error in initializeGame:`, err);
      throw err;
    }
  }

  static async resolveTrick(roomId) {
    const lockKey = `lock:room:${roomId}`;
    const stateKey = `room:state:${roomId}`;
    const redis = getRedisClient();

    return await withRoomLockRetry(lockKey, async () => {
      const rawState = await redis.get(stateKey);
      if (!rawState) throw new Error('Game state not found');
      
      const engine = new HeartsGameEngine();
      const parsedState = JSON.parse(rawState);
      if ((parsedState.currentTrick || []).length < 4) {
        return parsedState;
      }
      engine.loadState(parsedState);
      
      const newState = engine.resolveTrick();
      await redis.set(stateKey, JSON.stringify(newState));
      return newState;
    });
  }

  static async nextRound(roomId) {
    const lockKey = `lock:room:${roomId}`;
    const stateKey = `room:state:${roomId}`;
    const redis = getRedisClient();

    return await withRoomLockRetry(lockKey, async () => {
      const rawState = await redis.get(stateKey);
      if (!rawState) throw new Error('Game state not found');
      
      const engine = new HeartsGameEngine();
      const parsedState = JSON.parse(rawState);
      if (parsedState.phase !== 'ROUND_END') {
        return parsedState;
      }
      engine.loadState(parsedState);
      
      const newState = engine.nextRound();
      await redis.set(stateKey, JSON.stringify(newState));
      return newState;
    });
  }
}
