/**
 * src/utils/bot.runner.js
 * Orchestrates autonomous AI turns with realistic delays.
 */
import { createRequire } from 'module';
import GameService from '../services/game.service.js';
import RoomService from '../services/room.service.js';
import UserService from '../services/user.service.js';
import { getRedisClient } from '../config/redis.js';
import { sanitizeStateForPlayer, sanitizeStateForSpectator } from './state.sanitizer.js';
import { scheduleRoundAutoAdvance, clearRoundAutoAdvance } from './round.advance.js';

const require = createRequire(import.meta.url);
const { HeartsAI } = require('../../hearts-core/src/ai');
const HeartsGameEngine = require('../../hearts-core/HeartsGameEngine');

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const getBotDelay = () => Math.floor(Math.random() * (1500 - 800 + 1) + 800);
const DB_USER_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;

const RUNNER_KEY = (roomId) => `bot:running:${roomId}`;
const RUNNER_TTL_MS = 30_000; // 30s safety expiry

function isBotTurn(state, room) {
  if (state.turnIndex === -1) return false;
  const currentPlayerId = state.players[state.turnIndex].id;
  const slot = room.slots.find(s => s.playerId === currentPlayerId);
  return slot && slot.type === 'bot';
}

async function emitSanitizedState(io, roomId, state, room) {
  room.slots.forEach(slot => {
    if (slot.type === 'human' && slot.socketId) {
      const sanitized = sanitizeStateForPlayer(state, slot.playerId);
      if (state.turnIndex !== -1 && state.players[state.turnIndex].id === slot.playerId) {
        const engine = new HeartsGameEngine();
        engine.loadState(state);
        sanitized.validMoves = engine.getValidMoves(slot.playerId);
      } else {
        sanitized.validMoves = [];
      }
      io.to(slot.socketId).emit('GAME_STATE_UPDATE', sanitized);
    }
  });

  const spectatorState = sanitizeStateForSpectator(state);
  io.to(`spectators:${roomId}`).emit('GAME_STATE_UPDATE', spectatorState);
}

/**
 * Same transitions as PLAY_CARD in game.handler.js — bots must advance rounds and end games too.
 */
async function applyRoundAndGameOverTransitions(io, roomId, room, currentState) {
  let state = currentState;

  if (state.phase === 'ROUND_END') {
    const sourceScores = state.roundScores
      || state.players.map(p => ({ id: p.id, points: p.roundScore || 0 }));
    const roundScoresEnriched = sourceScores.map(rs => ({
      ...rs,
      name: state.players.find(p => p.id === rs.id)?.name || rs.id
    }));

    io.to(roomId).emit('ROUND_ENDED', {
      scores: roundScoresEnriched,
      shootTheMoon: state.shootTheMoon || false
    });
    scheduleRoundAutoAdvance(io, roomId, room, emitSanitizedState, runBotTurns);
  }

  if (state.phase === 'GAME_OVER') {
    clearRoundAutoAdvance(roomId);
    await RoomService.setStatus(roomId, 'finished');
    const winner = state.players.reduce((min, p) => (p.totalScore < min.totalScore ? p : min));
    io.to(roomId).emit('GAME_OVER', {
      finalScores: state.players.map(p => ({ id: p.id, score: p.totalScore })),
      winner
    });

    try {
      const sortedPlayers = [...state.players].sort((a, b) => a.totalScore - b.totalScore);
      const humanEntries = room.slots
        .filter(slot => slot.type === 'human' && DB_USER_ID_RE.test(slot.playerId))
        .map(slot => {
          const player = state.players.find(p => p.id === slot.playerId);
          const rank = sortedPlayers.findIndex(p => p.id === slot.playerId) + 1;
          return {
            userId: slot.playerId,
            finalScore: player.totalScore ?? player.roundScore,
            rank,
            shotMoon: player.shotMoon || false
          };
        });

      if (humanEntries.length > 0) {
        await UserService.recordGame(roomId, humanEntries, new Date(), state.roundNumber || 0);
      }
    } catch (recordErr) {
      console.error('[GameOver] Failed to record game:', recordErr.message);
    }

    return { terminal: true, state };
  }

  return { terminal: false, state };
}

async function executeBotTurns(io, roomId, state, room, difficulty) {
  let currentState = state;
  while (isBotTurn(currentState, room) && currentState.phase !== 'ROUND_END' && currentState.phase !== 'GAME_OVER') {
    try {
      const turnIndex = currentState.turnIndex;
      const botPlayer = currentState.players[turnIndex];
      console.log(`[BotRunner] Bot ${botPlayer.name} thinking...`);

      await delay(getBotDelay());

      const card = HeartsAI.pickCardToPlay(currentState, botPlayer.id, difficulty);
      if (!card) {
        throw new Error(`BOT_NO_VALID_MOVE for ${botPlayer.id}`);
      }
      console.log(`[BotRunner] Bot ${botPlayer.name} playing: ${card}`);

      const { state: newState, trickComplete } =
        await GameService.performAction(roomId, botPlayer.id, 'PLAY_CARD', { card });

      await emitSanitizedState(io, roomId, newState, room);
      currentState = newState;

      if (!trickComplete) {
        continue;
      }

      console.log(`[BotRunner] Trick complete. Waiting for resolution...`);
      await delay(1000);
      currentState = await GameService.resolveTrick(roomId);
      await getRedisClient().del(`room:pending:${roomId}`);

      const winnerIndex = currentState.turnIndex;
      const winner = currentState.players[winnerIndex];
      console.log(`[BotRunner] Trick resolved. Winner: ${winner?.name || winner?.id}`);

      io.to(roomId).emit('TRICK_RESOLVED', {
        winnerIndex,
        winnerId: winner?.id,
        winnerName: winner?.name
      });

      await emitSanitizedState(io, roomId, currentState, room);

      const { terminal, state: afterTransition } = await applyRoundAndGameOverTransitions(
        io,
        roomId,
        room,
        currentState
      );
      currentState = afterTransition;
      if (terminal) return;
    } catch (err) {
      console.error(`[BotRunner] Error in room ${roomId}:`, err.message);
      io.to(roomId).emit('ERROR', {
        code: 'BOT_EXECUTION_FAILED',
        message: err.message
      });
      return;
    }
  }
}

export async function runBotTurns(io, roomId, state, room, difficulty = 'MEDIUM') {
  const redis = getRedisClient();

  console.log(`[BotRunner] Checking turns for room ${roomId}, phase: ${state.phase}, turnIndex: ${state.turnIndex}`);

  if (state.phase === 'ROUND_END' || state.phase === 'GAME_OVER') {
    console.log(`[BotRunner] Game is in ${state.phase} phase, exiting.`);
    return;
  }

  if (!isBotTurn(state, room)) {
    const currentPlayer = state.players[state.turnIndex];
    console.log(
      `[BotRunner] Not a bot turn. Current player index: ${state.turnIndex}, Player: ${currentPlayer?.name} (${currentPlayer?.id})`
    );
    return;
  }

  const guardKey = RUNNER_KEY(roomId);
  const acquired = await redis.set(guardKey, '1', {
    NX: true,
    PX: RUNNER_TTL_MS
  });

  if (!acquired) {
    console.log(`[BotRunner] Guard active for ${roomId}, skipping duplicate activation`);
    return;
  }

  console.log(`[BotRunner] Guard acquired for ${roomId}. Starting sequence...`);
  try {
    await executeBotTurns(io, roomId, state, room, difficulty);
  } finally {
    await redis.del(guardKey);
    console.log(`[BotRunner] Guard released for ${roomId}`);
  }
}
