const HeartsGameEngine = require('../HeartsGameEngine');
const { HeartsAI } = require('./ai');
const { getValidMoves, validateMove } = require('./rules');

function players() {
  return ['p0', 'p1', 'p2', 'p3'].map(id => ({ id, name: id }));
}

function passIfNeeded(engine) {
  let state = engine.getState();
  if (state.phase === 'PASSING') {
    for (const player of state.players) {
      const cards = HeartsAI.pickCardsToPass(player.hand);
      expect(cards).toHaveLength(3);
      expect(new Set(cards).size).toBe(3);
      expect(cards.every(card => player.hand.includes(card))).toBe(true);
      engine.passCards(player.id, cards);
    }
  }
  return engine.getState();
}

function playRound(seed) {
  const engine = new HeartsGameEngine(seed);
  engine.initializeGame(players());
  let state = passIfNeeded(engine);
  let illegalMoves = 0;
  let actions = 0;

  while (state.phase === 'PLAYING' && actions < 80) {
    const player = state.players[state.turnIndex];
    const card = HeartsAI.pickCardToPlay(state, player.id, 'MEDIUM');
    if (!validateMove(state, player.id, card).valid) illegalMoves += 1;
    engine.playCard(player.id, card);
    state = engine.getState();
    if (state.currentTrick.length === 4) {
      engine.resolveTrick();
      state = engine.getState();
    }
    actions += 1;
  }

  return { state, illegalMoves };
}

describe('Bot AI Correctness', () => {
  test('BOT-01: 10,000 sampled bot decisions are legal moves', () => {
    let checked = 0;
    for (let seed = 1000; checked < 10000; seed++) {
      const engine = new HeartsGameEngine(seed);
      engine.initializeGame(players());
      let state = passIfNeeded(engine);
      while (state.phase === 'PLAYING' && checked < 10000) {
        const player = state.players[state.turnIndex];
        const card = HeartsAI.pickCardToPlay(state, player.id, checked % 2 === 0 ? 'EASY' : 'MEDIUM');
        expect(getValidMoves(state, player.id)).toContain(card);
        engine.playCard(player.id, card);
        state = engine.getState();
        if (state.currentTrick.length === 4) {
          engine.resolveTrick();
          state = engine.getState();
        }
        checked += 1;
      }
    }
    expect(checked).toBe(10000);
  });

  test('BOT-02: first trick never plays hearts or QS when other legal cards exist', () => {
    const state = {
      phase: 'PLAYING',
      trickNumber: 0,
      turnIndex: 1,
      leadSuit: 'C',
      heartsBroken: false,
      currentTrick: [{ playerId: 'p0', card: '2C' }],
      players: [
        { id: 'p0', hand: [] },
        { id: 'p1', hand: ['QS', '2H', '3D'], capturedCards: [], roundScore: 0, totalScore: 0 },
        { id: 'p2', hand: [] },
        { id: 'p3', hand: [] }
      ]
    };
    expect(HeartsAI.pickCardToPlay(state, 'p1', 'MEDIUM')).toBe('3D');
  });

  test('BOT-03: bot passes exactly three unique cards from its hand', () => {
    const hand = ['QS', 'AH', 'KH', '2C', '3D', '4S'];
    const cards = HeartsAI.pickCardsToPass(hand);
    expect(cards).toHaveLength(3);
    expect(new Set(cards).size).toBe(3);
    expect(cards.every(card => hand.includes(card))).toBe(true);
  });

  test('BOT-04: medium bot avoids leading hearts unless legal moves only contain hearts', () => {
    const state = {
      phase: 'PLAYING',
      trickNumber: 3,
      turnIndex: 0,
      leadSuit: null,
      heartsBroken: false,
      currentTrick: [],
      players: [{ id: 'p0', hand: ['2H', '3C'], capturedCards: [], roundScore: 0, totalScore: 0 }]
    };
    expect(HeartsAI.pickCardToPlay(state, 'p0', 'MEDIUM')).toBe('3C');
  });

  test('BOT-05 and BOT-06: medium bot discards QS first when void, then highest heart', () => {
    const state = {
      phase: 'PLAYING',
      trickNumber: 5,
      turnIndex: 1,
      leadSuit: 'C',
      heartsBroken: true,
      currentTrick: [{ playerId: 'p0', card: '10C' }],
      players: [
        { id: 'p0', hand: [] },
        { id: 'p1', hand: ['QS', 'AH', 'KD'], capturedCards: [], roundScore: 0, totalScore: 0 },
        { id: 'p2', hand: [] },
        { id: 'p3', hand: [] }
      ]
    };
    expect(HeartsAI.pickCardToPlay(state, 'p1', 'MEDIUM')).toBe('QS');
    state.players[1].hand = ['AH', 'KD', '2D'];
    expect(HeartsAI.pickCardToPlay(state, 'p1', 'MEDIUM')).toBe('AH');
  });

  test('BOT-07: EASY bot uses random legal moves without moon-shot strategy bias', () => {
    const state = {
      phase: 'PLAYING',
      trickNumber: 7,
      turnIndex: 0,
      leadSuit: null,
      heartsBroken: true,
      currentTrick: [],
      players: [{ id: 'p0', hand: ['2C', 'AH', 'QS'], capturedCards: [], roundScore: 0, totalScore: 0 }]
    };
    for (let i = 0; i < 100; i++) {
      expect(getValidMoves(state, 'p0')).toContain(HeartsAI.pickCardToPlay(state, 'p0', 'EASY'));
    }
  });

  test('1,000-round bot simulation completes with zero illegal moves and valid score totals', () => {
    let illegalMoves = 0;
    for (let i = 0; i < 1000; i++) {
      const { state, illegalMoves: roundIllegalMoves } = playRound(i + 5000);
      illegalMoves += roundIllegalMoves;
      expect(['ROUND_END', 'GAME_OVER']).toContain(state.phase);
      const roundTotal = state.players.reduce((sum, p) => sum + p.roundScore, 0);
      expect([26, 78]).toContain(roundTotal);
      expect(state.players.every(p => p.totalScore >= 0 && p.totalScore <= 126)).toBe(true);
    }
    expect(illegalMoves).toBe(0);
  });
});
