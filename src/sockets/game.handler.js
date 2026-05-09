/**
 * src/sockets/game.handler.js
 * Central socket event handler for Hearts multiplayer.
 */

import RoomService from '../services/room.service.js';
import GameService from '../services/game.service.js';
import UserService from '../services/user.service.js';
import { runBotTurns } from '../utils/bot.runner.js';
import { getRedisClient } from '../config/redis.js';
import { scheduleRoundAutoAdvance, clearRoundAutoAdvance } from '../utils/round.advance.js';
import {
  normalizeRoomSettings,
  validateSocketPayload,
  rejectInvalidSocketPayload,
  isRateLimited
} from '../utils/socket.validation.js';
import {
  sanitizeStateForPlayer,
  sanitizeStateForSpectator,
  sanitizeRoomForClient
} from '../utils/state.sanitizer.js';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { HeartsAI } = require('../../hearts-core/src/ai');
const HeartsGameEngine = require('../../hearts-core/HeartsGameEngine');

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const DB_USER_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;

export async function broadcastGameState(io, roomId, state, room) {
  if (!state) return;
  console.log(`[Socket] Broadcasting state. Phase: ${state.phase}, TurnIndex: ${state.turnIndex}`);

  for (const slot of room.slots) {
    if (slot.type === 'human' && slot.socketId) {
      const sanitized = sanitizeStateForPlayer(state, slot.playerId);

      if (state.turnIndex !== -1 && state.players[state.turnIndex].id === slot.playerId) {
        const engine = new HeartsGameEngine();
        engine.loadState(state);
        sanitized.validMoves = engine.getValidMoves(slot.playerId);
        console.log(`[Socket] Valid moves for player ${slot.playerId}:`, sanitized.validMoves);
      } else {
        sanitized.validMoves = [];
      }

      console.log(`[Socket] Sending update to player ${slot.playerId} (socket: ${slot.socketId})`);
      io.to(slot.socketId).emit('GAME_STATE_UPDATE', sanitized);
    }
  }

  const spectatorState = sanitizeStateForSpectator(state);
  io.to(`spectators:${roomId}`).emit('GAME_STATE_UPDATE', spectatorState);
}

export default function registerGameHandlers(io, socket) {
  
  socket.on('CREATE_ROOM', async (settings = {}) => {
    try {
      if (isRateLimited(socket, 'CREATE_ROOM')) return;
      const normalized = normalizeRoomSettings(settings);
      if (rejectInvalidSocketPayload(socket, 'CREATE_ROOM', normalized)) return;
      console.log(`[Socket] CREATE_ROOM request from ${socket.user.id}`);
      const { roomId, room } = await RoomService.createRoom(socket.user.id, socket.user.username, normalized.value);
      socket.join(roomId);
      socket.data.roomId = roomId;

      const updatedRoom = await RoomService.setPlayerConnected(roomId, socket.user.id, true, socket.id);
      
      console.log(`[Socket] Room Created: ${roomId} for host ${socket.user.id}`);
      socket.emit('ROOM_CREATED', { room: sanitizeRoomForClient(updatedRoom), roomId });
      io.to('lobby').emit('LOBBY_UPDATE', { action: 'ADD', room: sanitizeRoomForClient(updatedRoom) });
    } catch (err) {
      console.error(`[Socket Error] CREATE_ROOM:`, err.message);
      socket.emit('ERROR', { code: 'CREATE_FAILED', message: err.message });
    }
  });

  socket.on('JOIN_ROOM', async ({ roomId }) => {
    try {
      if (isRateLimited(socket, 'JOIN_ROOM')) return;
      const validation = validateSocketPayload({ roomId }, { roomId: true });
      if (rejectInvalidSocketPayload(socket, 'JOIN_ROOM', validation)) return;
      console.log(`[Socket] JOIN_ROOM request for ${roomId} from ${socket.user.id}`);
      const { room, slotIndex } = await RoomService.joinRoom(roomId, socket.user.id, socket.user.username, socket.id);
      socket.join(roomId);
      socket.data.roomId = roomId;

      socket.emit('ROOM_JOINED', { room: sanitizeRoomForClient(room), slotIndex });
      io.to(roomId).emit('ROOM_UPDATE', { room: sanitizeRoomForClient(room) });
      io.to('lobby').emit('LOBBY_UPDATE', { action: 'UPDATE', room: sanitizeRoomForClient(room) });

      if (room.slots.every(s => s.type !== 'empty')) {
        io.to(roomId).emit('ROOM_READY', { roomId });
      }
    } catch (err) {
      console.error(`[Socket Error] JOIN_ROOM:`, err.message);
      socket.emit('ERROR', { code: 'JOIN_FAILED', message: err.message });
    }
  });

  socket.on('START_GAME', async ({ roomId }) => {
    try {
      const validation = validateSocketPayload({ roomId }, { roomId: true });
      if (rejectInvalidSocketPayload(socket, 'START_GAME', validation)) return;
      console.log(`[Socket] START_GAME request for room ${roomId}`);
      let room = await RoomService.getRoom(roomId);
      if (!room) throw new Error('ROOM_NOT_FOUND');
      if (room.hostId !== socket.user.id) throw new Error('UNAUTHORIZED');
      if (room.status !== 'waiting') throw new Error('GAME_ALREADY_STARTED');

      room = await RoomService.fillWithBots(roomId, room.settings.botDifficulty);
      const players = room.slots.map(s => ({ id: s.playerId, name: s.playerName }));

      console.log(`[Socket] Initializing Engine for room ${roomId} with ${players.length} players`);
      let state = await GameService.initializeGame(roomId, players);
      room = await RoomService.setStatus(roomId, 'in_progress');

      if (state.phase === 'PASSING') {
        console.log(`[Socket] PASSING phase: Auto-passing for bots...`);
        for (const slot of room.slots) {
          if (slot.type === 'bot') {
            const botPlayer = state.players.find(p => p.id === slot.playerId);
            const botCards = HeartsAI.pickCardsToPass(botPlayer.hand);
            const { state: newState } = await GameService.performAction(roomId, slot.playerId, 'PASS_CARDS', { cards: botCards });
            state = newState;
          }
        }
      }

      console.log(`[Socket] Game initialized. Phase: ${state.phase}. Broadcasting...`);
      io.to(roomId).emit('ROOM_UPDATE', { room: sanitizeRoomForClient(room) });
      await broadcastGameState(io, roomId, state, room);
      io.to('lobby').emit('LOBBY_UPDATE', { action: 'UPDATE', room: sanitizeRoomForClient(room) });

      if (state.phase === 'PLAYING') {
        await runBotTurns(io, roomId, state, room, room.settings.botDifficulty);
      }
    } catch (err) {
      console.error(`[Socket Error] START_GAME:`, err.message);
      socket.emit('ERROR', { code: 'START_FAILED', message: err.message });
    }
  });

  socket.on('PLAY_CARD', async ({ roomId, card }) => {
    try {
      if (isRateLimited(socket, 'PLAY_CARD')) return;
      const validation = validateSocketPayload({ roomId, card }, { roomId: true, card: true });
      if (rejectInvalidSocketPayload(socket, 'PLAY_CARD', validation)) return;
      const room = await RoomService.getRoom(roomId);
      if (!room || room.status !== 'in_progress') throw new Error('INVALID_ROOM_STATE');

      const state = await GameService.getFullState(roomId);
      if (!state || state.phase !== 'PLAYING' || state.turnIndex < 0) throw new Error('NOT_PLAYING_PHASE');
      if (state.players[state.turnIndex].id !== socket.user.id) throw new Error('NOT_YOUR_TURN');

      const { state: newState, trickComplete } = await GameService.performAction(roomId, socket.user.id, 'PLAY_CARD', { card });
      await broadcastGameState(io, roomId, newState, room);

      let currentState = newState;

      if (trickComplete) {
        await delay(1000);
        const resolvedState = await GameService.resolveTrick(roomId);
        // Remove the pending marker since we handled it
        await getRedisClient().del(`room:pending:${roomId}`);
        
        const winnerIndex = resolvedState.turnIndex;
        const winner = resolvedState.players[winnerIndex];
        
        io.to(roomId).emit('TRICK_RESOLVED', { winnerIndex, winnerId: winner.id, winnerName: winner.name });
        await broadcastGameState(io, roomId, resolvedState, room);
        currentState = resolvedState;

        if (currentState.phase === 'ROUND_END') {
          const sourceScores = currentState.roundScores
            || currentState.players.map(p => ({ id: p.id, points: p.roundScore || 0 }));
          // Enrich scores with player names for UI
          const roundScoresEnriched = sourceScores.map(rs => ({
            ...rs,
            name: currentState.players.find(p => p.id === rs.id)?.name || rs.id
          }));

          io.to(roomId).emit('ROUND_ENDED', { 
            scores: roundScoresEnriched, 
            shootTheMoon: currentState.shootTheMoon || false 
          });
          scheduleRoundAutoAdvance(io, roomId, room, broadcastGameState, runBotTurns);
        }
      }

      if (currentState.phase === 'GAME_OVER') {
        clearRoundAutoAdvance(roomId);
        await RoomService.setStatus(roomId, 'finished');
        const winner = currentState.players.reduce((min, p) => p.totalScore < min.totalScore ? p : min);
        io.to(roomId).emit('GAME_OVER', { finalScores: currentState.players.map(p => ({id: p.id, score: p.totalScore})), winner });
        
        // Phase 2: Record Game History
        try {
          const sortedPlayers = [...currentState.players]
            .sort((a, b) => a.totalScore - b.totalScore);

          const humanEntries = room.slots
            .filter(slot => slot.type === 'human' && DB_USER_ID_RE.test(slot.playerId))
            .map(slot => {
              const player = currentState.players
                .find(p => p.id === slot.playerId);
              const rank = sortedPlayers
                .findIndex(p => p.id === slot.playerId) + 1;
              return {
                userId:     slot.playerId,
                finalScore: player.totalScore ?? player.roundScore,
                rank,
                shotMoon:   player.shotMoon || false
              };
            });

          if (humanEntries.length > 0) {
            await UserService.recordGame(
              roomId,
              humanEntries,
              new Date(),
              currentState.roundNumber || 0
            );
          }
        } catch (recordErr) {
          console.error('[GameOver] Failed to record game:', recordErr.message);
        }
        return;
      }

      await runBotTurns(io, roomId, currentState, room, room.settings.botDifficulty);
    } catch (err) {
      console.error(`[Socket Error] PLAY_CARD:`, err.message);
      socket.emit('ERROR', { code: 'PLAY_FAILED', message: err.message });
    }
  });

  socket.on('PASS_CARDS', async ({ roomId, cards }) => {
    try {
      if (isRateLimited(socket, 'PASS_CARDS')) return;
      const validation = validateSocketPayload({ roomId, cards }, { roomId: true, cards: true });
      if (rejectInvalidSocketPayload(socket, 'PASS_CARDS', validation)) return;
      const room = await RoomService.getRoom(roomId);
      if (!room) throw new Error('ROOM_NOT_FOUND');
      
      console.log(`[PASS_CARDS] Player ${socket.user.id} passing cards in room ${roomId}`);
      const { state: newState } = await GameService.performAction(roomId, socket.user.id, 'PASS_CARDS', { cards });
      
      await broadcastGameState(io, roomId, newState, room);

      // The engine automatically transitions to PLAYING and resets cardsToPass 
      // once the 4th player (human or bot) has passed.
      if (newState.phase === 'PLAYING') {
        console.log(`[PASS_CARDS] Transitioned to PLAYING phase. Triggering bot turns.`);
        await runBotTurns(io, roomId, newState, room, room.settings.botDifficulty);
      } else {
        // Still in PASSING phase. Check if we need to auto-pass for any remaining bots 
        // (though they usually pass in START_GAME, this is a safety fallback).
        const humanPlayers = room.slots.filter(s => s.type === 'human').map(s => s.playerId);
        const allHumansPassed = humanPlayers.every(pid => {
          const p = newState.players.find(pl => pl.id === pid);
          return p.cardsToPass && p.cardsToPass.length === 3;
        });

        if (allHumansPassed) {
          let finalState = newState;
          for (const slot of room.slots) {
            if (slot.type === 'bot') {
              const botPlayer = finalState.players.find(p => p.id === slot.playerId);
              if (!botPlayer.cardsToPass || botPlayer.cardsToPass.length === 0) {
                console.log(`[PASS_CARDS] Auto-passing for bot ${slot.playerName}`);
                const botCards = HeartsAI.pickCardsToPass(botPlayer.hand);
                const result = await GameService.performAction(roomId, slot.playerId, 'PASS_CARDS', { cards: botCards });
                finalState = result.state;
              }
            }
          }
          await broadcastGameState(io, roomId, finalState, room);
          if (finalState.phase === 'PLAYING') {
            await runBotTurns(io, roomId, finalState, room, room.settings.botDifficulty);
          }
        }
      }
    } catch (err) {
      console.error(`[Socket Error] PASS_CARDS:`, err.message);
      socket.emit('ERROR', { code: 'PASS_FAILED', message: err.message });
    }
  });

  socket.on('NEXT_ROUND', async ({ roomId }) => {
    try {
      const validation = validateSocketPayload({ roomId }, { roomId: true });
      if (rejectInvalidSocketPayload(socket, 'NEXT_ROUND', validation)) return;
      const room = await RoomService.getRoom(roomId);
      if (!room) throw new Error('ROOM_NOT_FOUND');
      if (room.hostId !== socket.user.id) throw new Error('UNAUTHORIZED: Only the host can advance the round');

      console.log(`[Socket] Host ${socket.user.id} advancing to next round in room ${roomId}`);
      clearRoundAutoAdvance(roomId);
      const newState = await GameService.nextRound(roomId);
      
      await broadcastGameState(io, roomId, newState, room);
      
      if (newState.phase === 'PLAYING') {
        await runBotTurns(io, roomId, newState, room, room.settings.botDifficulty);
      }
    } catch (err) {
      console.error(`[Socket Error] NEXT_ROUND:`, err.message);
      socket.emit('ERROR', { code: 'NEXT_ROUND_FAILED', message: err.message });
    }
  });

  socket.on('SPECTATE_ROOM', async ({ roomId }) => {
    try {
      const validation = validateSocketPayload({ roomId }, { roomId: true });
      if (rejectInvalidSocketPayload(socket, 'SPECTATE_ROOM', validation)) return;
      const room = await RoomService.getRoom(roomId);
      if (!room) throw new Error('ROOM_NOT_FOUND');
      await RoomService.addSpectator(roomId, socket.id, socket.user.id);
      socket.join(`spectators:${roomId}`);
      socket.data.roomId = roomId;
      socket.emit('SPECTATE_JOINED', { room: sanitizeRoomForClient(room) });
      const state = await GameService.getFullState(roomId);
      if (state) socket.emit('GAME_STATE_UPDATE', sanitizeStateForSpectator(state));
    } catch (err) {
      console.error(`[Socket Error] SPECTATE_ROOM:`, err.message);
      socket.emit('ERROR', { code: 'SPECTATE_FAILED', message: err.message });
    }
  });

  socket.on('GET_ROOM_STATE', async ({ roomId }) => {
    try {
      const validation = validateSocketPayload({ roomId }, { roomId: true });
      if (rejectInvalidSocketPayload(socket, 'GET_ROOM_STATE', validation)) return;
      // Update socket ID and join room group in case of refresh/reconnect
      socket.join(roomId);
      socket.data.roomId = roomId;
      await RoomService.setPlayerConnected(roomId, socket.user.id, true, socket.id);
      
      const room = await RoomService.getRoom(roomId);
      if (room) {
        // Notify everyone that the room state (like connection status) has updated
        io.to(roomId).emit('ROOM_UPDATE', { 
          room: sanitizeRoomForClient(room) 
        });

        // If game is in progress, also send the sanitized game state
        if (room.status === 'in_progress') {
          const state = await GameService.getFullState(roomId);
          if (state) {
            console.log(`[Socket] Sending initial game state for room ${roomId} to ${socket.user.id}`);
            const sanitized = sanitizeStateForPlayer(state, socket.user.id);
            
            // Add valid moves if it's this player's turn
            if (state.turnIndex !== -1 && state.players[state.turnIndex].id === socket.user.id) {
              const engine = new HeartsGameEngine();
              engine.loadState(state);
              sanitized.validMoves = engine.getValidMoves(socket.user.id);
            }
            
            socket.emit('GAME_STATE_UPDATE', sanitized);
          }
        }
      }
    } catch (err) {
      console.error(`[GET_ROOM_STATE Error]:`, err.message);
      socket.emit('ERROR', { code: 'ROOM_NOT_FOUND', message: err.message });
    }
  });

  socket.on('disconnect', async () => {
    try {
      const roomId = socket.data.roomId;
      const userId = socket.user?.id;
      if (roomId && userId) {
        const room = await RoomService.setPlayerConnected(roomId, userId, false, null);
        if (room) {
          io.to(roomId).emit('PLAYER_STATUS', {
            playerId: userId,
            playerName: socket.user.username,
            connected: false
          });
          await RoomService.removeSpectator(roomId, socket.id);
        }
      }
    } catch (err) {
      console.error('[Socket Error] disconnect:', err.message);
    }
    console.log(`📡 Socket disconnected: ${socket.id}`);
  });
}
