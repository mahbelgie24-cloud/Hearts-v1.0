const HeartsGameEngine = require('../HeartsGameEngine');
const { createInitialState, startNewRound, executePass, resolveTrick } = require('./engine');
const { validateMove, getValidMoves } = require('./rules');
const { calculateRoundScores, updateStateWithScores } = require('./scoring');
const { HeartsAI } = require('./ai');

const HEARTS = ['2H', '3H', '4H', '5H', '6H', '7H', '8H', '9H', '10H', 'JH', 'QH', 'KH', 'AH'];

function players() {
  return ['p0', 'p1', 'p2', 'p3'].map(id => ({ id, name: id }));
}

function initialized(seed = 1) {
  const engine = new HeartsGameEngine(seed);
  return { engine, state: engine.initializeGame(players()) };
}

function passIfNeeded(engine) {
  let state = engine.getState();
  if (state.phase === 'PASSING') {
    for (const player of state.players) {
      engine.passCards(player.id, player.hand.slice(0, 3));
    }
  }
  return engine.getState();
}

function playOneRound(seed = 1) {
  const { engine } = initialized(seed);
  let state = passIfNeeded(engine);
  let guard = 0;
  while (state.phase === 'PLAYING' && guard < 80) {
    const player = state.players[state.turnIndex];
    const card = HeartsAI.pickCardToPlay(state, player.id, 'MEDIUM');
    engine.playCard(player.id, card);
    state = engine.getState();
    if (state.currentTrick.length === 4) {
      engine.resolveTrick();
      state = engine.getState();
    }
    guard += 1;
  }
  return state;
}

function basePlayingState(overrides = {}) {
  return {
    phase: 'PLAYING',
    roundNumber: 1,
    trickNumber: 0,
    passDirection: 'LEFT',
    turnIndex: 0,
    leadSuit: null,
    heartsBroken: false,
    currentTrick: [],
    players: players().map(p => ({
      ...p,
      hand: [],
      capturedCards: [],
      cardsToPass: [],
      roundScore: 0,
      totalScore: 0
    })),
    ...overrides
  };
}

function scoredState(capturedCards, totals = [0, 0, 0, 0]) {
  return {
    phase: 'PLAYING',
    players: players().map((p, i) => ({
      ...p,
      hand: [],
      capturedCards: capturedCards[i] || [],
      cardsToPass: [],
      roundScore: 0,
      totalScore: totals[i]
    }))
  };
}

function playActions(engine, count) {
  let state = engine.getState();
  for (let i = 0; i < count && state.phase === 'PLAYING'; i++) {
    const player = state.players[state.turnIndex];
    const validMoves = engine.getValidMoves(player.id);
    expect(validMoves.length).toBeGreaterThan(0);
    engine.playCard(player.id, validMoves[0]);
    state = engine.getState();
    if (state.currentTrick.length === 4) {
      engine.resolveTrick();
      state = engine.getState();
    }
  }
  return state;
}

describe('Deck and Shuffle', () => {
  test('deck contains exactly 52 unique cards', () => {
    const { state } = initialized(100);
    const deck = state.players.flatMap(p => p.hand);
    expect(deck).toHaveLength(52);
    expect(new Set(deck).size).toBe(52);
  });

  test('deterministic shuffle: same seed produces same order', () => {
    expect(initialized(42).state.players.map(p => p.hand)).toEqual(initialized(42).state.players.map(p => p.hand));
  });

  test('different seeds produce different orders', () => {
    expect(initialized(42).state.players.map(p => p.hand)).not.toEqual(initialized(43).state.players.map(p => p.hand));
  });
});

describe('Passing Phase', () => {
  test('pass directions rotate across four rounds', () => {
    let state = createInitialState(7);
    expect(startNewRound(state).state.passDirection).toBe('LEFT');
    state = { ...startNewRound(state).state, phase: 'ROUND_END' };
    expect(startNewRound(state).state.passDirection).toBe('RIGHT');
    state = { ...startNewRound(state).state, phase: 'ROUND_END' };
    expect(startNewRound(state).state.passDirection).toBe('ACROSS');
    state = { ...startNewRound(state).state, phase: 'ROUND_END' };
    expect(startNewRound(state).state.passDirection).toBe('NONE');
  });

  test('passing 3 cards moves them to correct recipients', () => {
    const { engine } = initialized(8);
    const before = engine.getState();
    const passed = before.players.map(p => p.hand.slice(0, 3));
    before.players.forEach((p, i) => engine.passCards(p.id, passed[i]));
    const after = engine.getState();
    expect(after.phase).toBe('PLAYING');
    expect(passed[0].every(card => after.players[1].hand.includes(card))).toBe(true);
  });

  test('passing wrong number or missing cards throws', () => {
    const { engine, state } = initialized(9);
    expect(() => engine.passCards(state.players[0].id, state.players[0].hand.slice(0, 2))).toThrow();
    expect(() => engine.passCards(state.players[0].id, ['2C', '3C', '4C'])).toThrow();
  });
});

describe('Move Validation', () => {
  test('first trick must start with 2 of clubs', () => {
    const { engine } = initialized(10);
    const state = passIfNeeded(engine);
    const p = state.players[state.turnIndex];
    const other = p.hand.find(c => c !== '2C');
    expect(() => engine.playCard(p.id, other)).toThrow('First trick must lead with 2 of Clubs');
  });

  test('must follow suit when able and can play any card when void', () => {
    const state = {
      phase: 'PLAYING',
      trickNumber: 1,
      turnIndex: 1,
      leadSuit: 'C',
      heartsBroken: true,
      currentTrick: [{ playerId: 'p0', card: '10C' }],
      players: [
        { id: 'p0', hand: [] },
        { id: 'p1', hand: ['2C', 'AH'] },
        { id: 'p2', hand: ['2H', '3H'] },
        { id: 'p3', hand: [] }
      ]
    };
    expect(validateMove(state, 'p1', 'AH').valid).toBe(false);
    expect(validateMove({ ...state, turnIndex: 2 }, 'p2', '2H').valid).toBe(true);
  });

  test('cannot lead hearts until broken unless only hearts remain', () => {
    const base = {
      phase: 'PLAYING',
      trickNumber: 2,
      turnIndex: 0,
      leadSuit: null,
      heartsBroken: false,
      currentTrick: [],
      players: [{ id: 'p0', hand: ['2H', '3C'] }]
    };
    expect(validateMove(base, 'p0', '2H').valid).toBe(false);
    expect(validateMove({ ...base, players: [{ id: 'p0', hand: ['2H', '3H'] }] }, 'p0', '2H').valid).toBe(true);
  });

  test('trick winner is highest card in lead suit and off-suit cards never win', () => {
    const state = {
      leadSuit: 'C',
      trickNumber: 1,
      turnIndex: 0,
      currentTrick: [
        { playerId: 'p0', card: '10C' },
        { playerId: 'p1', card: 'AH' },
        { playerId: 'p2', card: 'KC' },
        { playerId: 'p3', card: '2C' }
      ],
      players: players().map(p => ({ ...p, hand: [], capturedCards: [], roundScore: 0, totalScore: 0 }))
    };
    expect(resolveTrick(state).state.turnIndex).toBe(2);
  });
});

describe('Scoring', () => {
  test('point card values and shoot the moon', () => {
    expect(calculateRoundScores([
      { capturedCards: ['2H', '3H'] },
      { capturedCards: ['QS'] },
      { capturedCards: ['AC'] },
      { capturedCards: [] }
    ])).toEqual([2, 13, 0, 0]);

    expect(calculateRoundScores([
      { capturedCards: Array.from({ length: 13 }, (_, i) => `${i + 2 > 10 ? ['J', 'Q', 'K', 'A'][i - 9] : i + 2}H`).concat('QS') },
      { capturedCards: [] },
      { capturedCards: [] },
      { capturedCards: [] }
    ])).toEqual([0, 26, 26, 26]);
  });

  test('game ends when any player reaches 100 and lowest score wins', () => {
    const state = {
      players: [
        { id: 'p0', totalScore: 99, capturedCards: ['2H'] },
        { id: 'p1', totalScore: 10, capturedCards: [] },
        { id: 'p2', totalScore: 20, capturedCards: [] },
        { id: 'p3', totalScore: 30, capturedCards: [] }
      ]
    };
    const updated = updateStateWithScores(state);
    expect(updated.phase).toBe('GAME_OVER');
    expect([...updated.players].sort((a, b) => a.totalScore - b.totalScore)[0].id).toBe('p1');
  });
});

describe('Rule Verification', () => {
  test('RULE-01 and RULE-11: first trick is led by current holder of 2C, including after passing', () => {
    const { engine } = initialized(21);
    const before = engine.getState();
    const passed = before.players.map(p => p.hand.slice(0, 3));
    before.players.forEach((p, i) => {
      if (p.hand.includes('2C') && !passed[i].includes('2C')) {
        passed[i][0] = '2C';
      }
    });
    before.players.forEach((p, i) => engine.passCards(p.id, passed[i]));
    const after = engine.getState();
    expect(after.players[after.turnIndex].hand).toContain('2C');
    expect(() => engine.playCard(after.players[after.turnIndex].id, after.players[after.turnIndex].hand.find(c => c !== '2C'))).toThrow();
  });

  test('RULE-02: first trick blocks hearts and QS when a non-point discard is available', () => {
    const state = basePlayingState({
      trickNumber: 0,
      turnIndex: 1,
      leadSuit: 'C',
      currentTrick: [{ playerId: 'p0', card: '2C' }]
    });
    state.players[1].hand = ['QS', '2H', '3D'];
    expect(validateMove(state, 'p1', 'QS').valid).toBe(false);
    expect(validateMove(state, 'p1', '2H').valid).toBe(false);
    expect(validateMove(state, 'p1', '3D').valid).toBe(true);
  });

  test('RULE-02 exception: first trick allows points when only point cards are held', () => {
    const state = basePlayingState({
      trickNumber: 0,
      turnIndex: 1,
      leadSuit: 'C',
      currentTrick: [{ playerId: 'p0', card: '2C' }]
    });
    state.players[1].hand = ['QS', '2H', '3H'];
    expect(validateMove(state, 'p1', 'QS').valid).toBe(true);
    expect(validateMove(state, 'p1', '2H').valid).toBe(true);
  });

  test('RULE-03: players must follow suit when able and may discard when void', () => {
    const state = basePlayingState({
      trickNumber: 4,
      turnIndex: 2,
      leadSuit: 'S',
      heartsBroken: true,
      currentTrick: [{ playerId: 'p1', card: '10S' }]
    });
    state.players[2].hand = ['2S', 'AH'];
    expect(validateMove(state, 'p2', 'AH').valid).toBe(false);
    state.players[2].hand = ['2D', 'AH'];
    expect(validateMove(state, 'p2', 'AH').valid).toBe(true);
  });

  test('RULE-04: hearts cannot be led until broken unless all remaining cards are hearts', () => {
    const state = basePlayingState({ trickNumber: 5, turnIndex: 0, heartsBroken: false });
    state.players[0].hand = ['2H', '3C'];
    expect(validateMove(state, 'p0', '2H').valid).toBe(false);
    state.players[0].hand = ['2H', '3H'];
    expect(validateMove(state, 'p0', '2H').valid).toBe(true);
  });

  test('RULE-05: highest card in lead suit wins; off-suit cards cannot win', () => {
    const state = basePlayingState({
      trickNumber: 6,
      leadSuit: 'D',
      currentTrick: [
        { playerId: 'p0', card: '9D' },
        { playerId: 'p1', card: 'AS' },
        { playerId: 'p2', card: 'KD' },
        { playerId: 'p3', card: 'AH' }
      ]
    });
    expect(resolveTrick(state).state.turnIndex).toBe(2);
  });

  test('RULE-06: card scoring values are hearts=1, QS=13, all others=0', () => {
    expect(calculateRoundScores([
      { capturedCards: ['2H', 'AH', 'QS', 'AC', 'KD'] },
      { capturedCards: [] },
      { capturedCards: [] },
      { capturedCards: [] }
    ])).toEqual([15, 0, 0, 0]);
  });

  test('RULE-07 and RULE-08: moon scoring applies and game ends at 100 with lowest score winning', () => {
    const updated = updateStateWithScores(scoredState([
      HEARTS.concat('QS'),
      [],
      [],
      []
    ], [80, 95, 90, 75]));
    expect(updated.players.map(p => p.roundScore)).toEqual([0, 26, 26, 26]);
    expect(updated.phase).toBe('GAME_OVER');
    expect([...updated.players].sort((a, b) => a.totalScore - b.totalScore)[0].id).toBe('p0');
  });

  test('RULE-09: passing direction pattern repeats every four rounds', () => {
    let state = createInitialState(31);
    const directions = [];
    for (let i = 0; i < 8; i++) {
      state = startNewRound(state).state;
      directions.push(state.passDirection);
      state = { ...state, phase: 'ROUND_END' };
    }
    expect(directions).toEqual(['LEFT', 'RIGHT', 'ACROSS', 'NONE', 'LEFT', 'RIGHT', 'ACROSS', 'NONE']);
  });

  test('RULE-10 and RULE-12: passing requires exactly three unique cards from own hand', () => {
    const { engine, state } = initialized(32);
    const player = state.players[0];
    expect(() => engine.passCards(player.id, player.hand.slice(0, 2))).toThrow('Must pass exactly 3 cards');
    expect(() => engine.passCards(player.id, [player.hand[0], player.hand[0], player.hand[1]])).toThrow('Passed cards must be unique');
    expect(() => engine.passCards(player.id, ['2C', '3C', '4C'].filter(c => !player.hand.includes(c)).concat(player.hand).slice(0, 3))).toThrow('Cannot pass cards not in your hand');
  });
});

describe('Shoot the Moon Edge Cases', () => {
  test('CASE A: all hearts without QS is normal scoring', () => {
    expect(calculateRoundScores([{ capturedCards: HEARTS }, { capturedCards: ['QS'] }, { capturedCards: [] }, { capturedCards: [] }]))
      .toEqual([13, 13, 0, 0]);
  });

  test('CASE B: QS plus twelve hearts is not a moon shot', () => {
    expect(calculateRoundScores([{ capturedCards: HEARTS.slice(0, 12).concat('QS') }, { capturedCards: ['AH'] }, { capturedCards: [] }, { capturedCards: [] }]))
      .toEqual([25, 1, 0, 0]);
  });

  test('CASE C: all hearts plus QS is a moon shot and totals accumulate', () => {
    const updated = updateStateWithScores(scoredState([[], HEARTS.concat('QS'), [], []], [10, 20, 30, 40]));
    expect(updated.players.map(p => p.roundScore)).toEqual([26, 0, 26, 26]);
    expect(updated.players.map(p => p.totalScore)).toEqual([36, 20, 56, 66]);
    expect(updated.shootTheMoon).toBe(true);
  });

  test('CASE D: moon shot can end game and shooter wins when others cross 100', () => {
    const updated = updateStateWithScores(scoredState([HEARTS.concat('QS'), [], [], []], [80, 95, 90, 70]));
    expect(updated.phase).toBe('GAME_OVER');
    expect(updated.players.map(p => p.totalScore)).toEqual([80, 121, 116, 96]);
    expect([...updated.players].sort((a, b) => a.totalScore - b.totalScore)[0].id).toBe('p0');
  });

  test('CASE E: final-round moon shot triggers game-over after moon scores are applied', () => {
    const updated = updateStateWithScores(scoredState([[], [], HEARTS.concat('QS'), []], [91, 88, 92, 73]));
    expect(updated.phase).toBe('GAME_OVER');
    expect(updated.players.map(p => p.roundScore)).toEqual([26, 26, 0, 26]);
  });
});

describe('State Serialization Round Trip', () => {
  test('state survives JSON round trip and continues with identical valid moves', () => {
    const { engine } = initialized(41);
    passIfNeeded(engine);
    const beforeSerialize = playActions(engine, 5);
    const currentPlayer = beforeSerialize.players[beforeSerialize.turnIndex];
    const validBefore = engine.getValidMoves(currentPlayer.id);

    const restored = new HeartsGameEngine();
    restored.loadState(JSON.parse(JSON.stringify(beforeSerialize)));
    expect(restored.getValidMoves(currentPlayer.id)).toEqual(validBefore);

    const after = playActions(restored, 5);
    const handCount = after.players.reduce((sum, p) => sum + p.hand.length, 0);
    const capturedCount = after.players.reduce((sum, p) => sum + p.capturedCards.length, 0);
    expect(handCount + capturedCount + after.currentTrick.length).toBe(52);
    expect(after.players.every(p => p.totalScore >= 0 && p.roundScore >= 0)).toBe(true);
  });
});

describe('Bot AI and Serialization', () => {
  test('bot always returns a valid move from valid moves list', () => {
    const { engine } = initialized(11);
    const state = passIfNeeded(engine);
    const player = state.players[state.turnIndex];
    const card = HeartsAI.pickCardToPlay(state, player.id, 'MEDIUM');
    expect(getValidMoves(state, player.id)).toContain(card);
    expect(player.hand).toContain(card);
  });

  test('1000 simulated rounds complete without errors and scores sum correctly', () => {
    for (let i = 0; i < 1000; i++) {
      const state = playOneRound(i + 100);
      expect(['ROUND_END', 'GAME_OVER']).toContain(state.phase);
      const roundTotal = state.players.reduce((sum, p) => sum + p.roundScore, 0);
      expect(roundTotal === 26 || roundTotal === 78).toBe(true);
    }
  });

  test('state can be serialized, restored, and continued', () => {
    const { engine } = initialized(12);
    const state = passIfNeeded(engine);
    const restored = new HeartsGameEngine();
    restored.loadState(JSON.parse(JSON.stringify(state)));
    const player = state.players[state.turnIndex];
    expect(restored.getValidMoves(player.id)).toEqual(engine.getValidMoves(player.id));
    restored.playCard(player.id, restored.getValidMoves(player.id)[0]);
    expect(restored.getState().currentTrick).toHaveLength(1);
  });
});
