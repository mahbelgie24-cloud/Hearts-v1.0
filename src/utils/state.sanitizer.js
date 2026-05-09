/**
 * src/utils/state.sanitizer.js
 * Privacy layer for Hearts Multiplayer.
 */

export function sanitizeStateForPlayer(state, playerId) {
  if (!state || !state.players) return null;

  const playerExists = state.players.some(p => p.id === playerId);
  if (!playerExists) {
    throw new Error('PLAYER_NOT_IN_GAME');
  }

  const sanitized = JSON.parse(JSON.stringify(state));

  sanitized.players = sanitized.players.map(p => {
    const isTarget = p.id === playerId;
    return {
      ...p,
      cardCount: p.hand ? p.hand.length : 0,
      hand: isTarget ? p.hand : [] 
    };
  });

  const targetPlayer = state.players.find(p => p.id === playerId);
  
  sanitized.yourHand = targetPlayer ? targetPlayer.hand : [];
  sanitized.perspective = playerId;
  sanitized.validMoves = []; 

  return sanitized;
}

export function sanitizeStateForSpectator(state) {
  if (!state || !state.players) return null;

  const sanitized = JSON.parse(JSON.stringify(state));

  sanitized.players = sanitized.players.map(p => ({
    ...p,
    cardCount: p.hand ? p.hand.length : 0,
    hand: []
  }));

  sanitized.yourHand = null;
  sanitized.validMoves = null;
  sanitized.perspective = 'spectator';

  return sanitized;
}

export function sanitizeRoomForClient(room) {
  if (!room) return null;

  const sanitized = JSON.parse(JSON.stringify(room));

  if (sanitized.slots) {
    sanitized.slots = sanitized.slots.map(slot => {
      const { socketId, ...publicSlot } = slot;
      return publicSlot;
    });
  }

  if (sanitized.spectators) {
    sanitized.spectators = sanitized.spectators.map(spec => {
      const { socketId, ...publicSpec } = spec;
      return publicSpec;
    });
  }

  sanitized.playerCount = room.slots.filter(s => s.type !== 'empty').length;
  sanitized.humanCount = room.slots.filter(s => s.type === 'human').length;

  return sanitized;
}
