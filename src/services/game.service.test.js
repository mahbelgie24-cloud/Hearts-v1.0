import { jest } from '@jest/globals';

const store = new Map();

const redis = {
  async get(key) {
    return store.get(key) || null;
  },
  async set(key, value, opts = {}) {
    if (opts.NX && store.has(key)) return null;
    store.set(key, value);
    return 'OK';
  },
  async del(key) {
    return store.delete(key) ? 1 : 0;
  }
};

jest.unstable_mockModule('../config/redis.js', () => ({
  getRedisClient: () => redis
}));

const { default: GameService } = await import('./game.service.js');

function players() {
  return ['p0', 'p1', 'p2', 'p3'].map(id => ({ id, name: id }));
}

async function startedGame(roomId = 'room-test') {
  const state = await GameService.initializeGame(roomId, players());
  let current = state;
  if (current.phase === 'PASSING') {
    for (const p of current.players) {
      const result = await GameService.performAction(roomId, p.id, 'PASS_CARDS', { cards: p.hand.slice(0, 3) });
      current = result.state;
    }
  }
  return current;
}

describe('GameService', () => {
  beforeEach(() => {
    store.clear();
  });

  test('initializeGame creates valid 4-player state', async () => {
    const state = await GameService.initializeGame('room-a', players());
    expect(state.players).toHaveLength(4);
    expect(state.players.flatMap(p => p.hand)).toHaveLength(52);
  });

  test('playCard updates state', async () => {
    const state = await startedGame('room-b');
    const player = state.players[state.turnIndex];
    const card = player.hand.includes('2C') ? '2C' : state.validMoves[0];
    const result = await GameService.performAction('room-b', player.id, 'PLAY_CARD', { card });
    expect(result.state.currentTrick).toHaveLength(1);
  });

  test('playCard rejects invalid move and wrong player', async () => {
    const state = await startedGame('room-c');
    const current = state.players[state.turnIndex];
    const wrong = state.players.find(p => p.id !== current.id);
    await expect(GameService.performAction('room-c', wrong.id, 'PLAY_CARD', { card: wrong.hand[0] })).rejects.toThrow();
    await expect(GameService.performAction('room-c', current.id, 'PLAY_CARD', { card: 'AH' })).rejects.toThrow();
  });

  test('resolveTrick advances to next player or round', async () => {
    let state = await startedGame('room-d');
    for (let i = 0; i < 4; i++) {
      const player = state.players[state.turnIndex];
      const result = await GameService.performAction('room-d', player.id, 'PLAY_CARD', { card: resultSafeCard(state, player.id) });
      state = result.state;
    }
    const resolved = await GameService.resolveTrick('room-d');
    expect(resolved.currentTrick).toHaveLength(0);
    expect(resolved.turnIndex).toBeGreaterThanOrEqual(0);
  });

  test('distributed lock prevents concurrent state corruption', async () => {
    await GameService.initializeGame('room-e', players());
    await redis.set('lock:room:room-e', 'held', { NX: true });
    await expect(GameService.performAction('room-e', 'p0', 'PLAY_CARD', { card: '2C' })).rejects.toThrow(/LOCK_CONTENTION/);
  });
});

function resultSafeCard(state, playerId) {
  const current = state.players.find(p => p.id === playerId);
  const valid = state.validMoves && state.players[state.turnIndex].id === playerId
    ? state.validMoves
    : current.hand;
  return valid[0];
}
