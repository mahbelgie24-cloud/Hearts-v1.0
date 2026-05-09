import {
  sanitizeStateForPlayer,
  sanitizeStateForSpectator,
  sanitizeRoomForClient
} from './state.sanitizer.js';

function state() {
  return {
    phase: 'PLAYING',
    turnIndex: 0,
    players: [
      { id: 'p0', hand: ['2C', '3C'] },
      { id: 'p1', hand: ['AH', 'QS'] },
      { id: 'p2', hand: ['4D'] },
      { id: 'p3', hand: [] }
    ],
    currentTrick: []
  };
}

describe('State Sanitizer', () => {
  test('player receives own hand in full', () => {
    const sanitized = sanitizeStateForPlayer(state(), 'p0');
    expect(sanitized.yourHand).toEqual(['2C', '3C']);
    expect(sanitized.players[0].hand).toEqual(['2C', '3C']);
  });

  test('player receives no cards from opponent hands and receives counts', () => {
    const sanitized = sanitizeStateForPlayer(state(), 'p0');
    expect(sanitized.players[1].hand).toEqual([]);
    expect(sanitized.players[1].cardCount).toBe(2);
    expect(JSON.stringify(sanitized)).not.toContain('AH');
    expect(JSON.stringify(sanitized)).not.toContain('QS');
  });

  test('valid moves placeholder is empty until broadcaster enriches current player', () => {
    const sanitized = sanitizeStateForPlayer(state(), 'p0');
    expect(sanitized.validMoves).toEqual([]);
    expect(sanitized.perspective).toBe('p0');
  });

  test('spectator receives no hand data from any player and all card counts', () => {
    const sanitized = sanitizeStateForSpectator(state());
    expect(sanitized.yourHand).toBeNull();
    expect(sanitized.players.map(p => p.hand)).toEqual([[], [], [], []]);
    expect(sanitized.players.map(p => p.cardCount)).toEqual([2, 2, 1, 0]);
    expect(JSON.stringify(sanitized)).not.toContain('2C');
    expect(JSON.stringify(sanitized)).not.toContain('AH');
  });

  test('socket IDs stripped from room metadata', () => {
    const room = {
      slots: [{ playerId: 'p0', socketId: 'secret-socket', type: 'human' }],
      spectators: [{ userId: 's0', socketId: 'secret-spec' }]
    };
    const sanitized = sanitizeRoomForClient(room);
    expect(sanitized.slots[0].socketId).toBeUndefined();
    expect(sanitized.spectators[0].socketId).toBeUndefined();
    expect(sanitized.playerCount).toBe(1);
    expect(sanitized.humanCount).toBe(1);
  });
});
