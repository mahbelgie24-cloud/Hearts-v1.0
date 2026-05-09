/**
 * src/engine.js
 * Pure Functional Core for HeartsEngine.
 */
const { shuffle, createRandom } = require('./random');
const { validateMove } = require('./rules');
const { updateStateWithScores } = require('./scoring');

const SUITS = ['C', 'D', 'S', 'H'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const RANK_VALUES = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14 };

function createInitialState(seed = Date.now()) {
  return {
    seed,
    phase: 'INITIAL',
    roundNumber: 0,
    trickNumber: 0,
    passDirection: 'NONE',
    turnIndex: -1,
    leadSuit: null,
    heartsBroken: false,
    players: Array.from({ length: 4 }, (_, i) => ({
      id: `p${i}`,
      hand: [],
      capturedCards: [],
      cardsToPass: [],
      roundScore: 0,
      totalScore: 0
    })),
    currentTrick: []
  };
}

function startNewRound(state) {
  const roundNumber = state.roundNumber + 1;
  const passDirections = ['LEFT', 'RIGHT', 'ACROSS', 'NONE'];
  const passDirection = passDirections[(roundNumber - 1) % 4];
  
  const random = createRandom(state.seed + roundNumber);
  const deck = [];
  SUITS.forEach(s => RANKS.forEach(r => deck.push(r + s)));
  const shuffledDeck = shuffle(deck, random);

  const players = state.players.map((p, i) => ({
    ...p,
    hand: shuffledDeck.slice(i * 13, (i + 1) * 13),
    capturedCards: [],
    cardsToPass: [],
    roundScore: 0
  }));

  const phase = passDirection === 'NONE' ? 'PLAYING' : 'PASSING';
  let turnIndex = -1;
  
  if (phase === 'PLAYING') {
    turnIndex = players.findIndex(p => p.hand.includes('2C'));
  }

  return {
    ok: true,
    state: {
      ...state,
      roundNumber,
      trickNumber: 0,
      phase,
      passDirection,
      heartsBroken: false,
      leadSuit: null,
      players,
      turnIndex,
      currentTrick: []
    }
  };
}

function executePass(state) {
  const { passDirection: direction, players } = state;

  const getTargetIndex = (i) => {
    if (direction === 'LEFT') return (i + 1) % 4;
    if (direction === 'RIGHT') return (i + 3) % 4;
    if (direction === 'ACROSS') return (i + 2) % 4;
    return i;
  };

  // Create deep clones of hands to avoid reference issues
  const newHands = players.map(p => [...p.hand]);
  
  // 1. Remove cards that were passed
  players.forEach((p, i) => {
    newHands[i] = newHands[i].filter(card => !p.cardsToPass.includes(card));
  });

  // 2. Add cards to targets
  players.forEach((p, i) => {
    const targetIndex = getTargetIndex(i);
    newHands[targetIndex].push(...p.cardsToPass);
  });

  const newPlayers = players.map((p, i) => ({
    ...p,
    hand: newHands[i],
    cardsToPass: [] // Reset
  }));

  return {
    ok: true,
    state: {
      ...state,
      phase: 'PLAYING',
      players: newPlayers,
      turnIndex: newPlayers.findIndex(p => p.hand.includes('2C'))
    }
  };
}

function playCard(state, playerId, card) {
  const validation = validateMove(state, playerId, card);
  if (!validation.valid) {
    return { ok: false, error: { type: validation.type, message: validation.message } };
  }

  const playerIndex = state.players.findIndex(p => p.id === playerId);
  const newPlayers = state.players.map((p, i) => 
    i === playerIndex ? { ...p, hand: p.hand.filter(c => c !== card) } : p
  );

  const newCurrentTrick = [...state.currentTrick, { playerId, card }];
  
  return {
    ok: true,
    state: {
      ...state,
      players: newPlayers,
      currentTrick: newCurrentTrick,
      leadSuit: newCurrentTrick.length === 1 ? card.slice(-1) : state.leadSuit,
      heartsBroken: state.heartsBroken || card.endsWith('H'),
      turnIndex: (state.turnIndex + 1) % 4
    }
  };
}

function resolveTrick(state) {
  if (state.currentTrick.length !== 4) {
    return { ok: false, error: { type: 'TRICK_NOT_COMPLETE', message: 'Wait for all players to move' } };
  }

  let winnerIndex = -1;
  let highestValue = -1;

  state.currentTrick.forEach(play => {
    const card = play.card;
    const suit = card.slice(-1);
    const value = RANK_VALUES[card.slice(0, -1)];

    if (suit === state.leadSuit && value > highestValue) {
      highestValue = value;
      winnerIndex = state.players.findIndex(p => p.id === play.playerId);
    }
  });

  const trickPoints = state.currentTrick.reduce((sum, play) => {
    const card = play.card;
    if (card.endsWith('H')) return sum + 1;
    if (card === 'QS') return sum + 13;
    return sum;
  }, 0);

  const newPlayers = state.players.map((p, i) => 
    i === winnerIndex ? { 
      ...p, 
      capturedCards: [...p.capturedCards, ...state.currentTrick.map(t => t.card)],
      roundScore: (p.roundScore || 0) + trickPoints
    } : p
  );

  const nextTrickNumber = state.trickNumber + 1;
  let newState = {
    ...state,
    players: newPlayers,
    currentTrick: [],
    leadSuit: null,
    turnIndex: winnerIndex,
    trickNumber: nextTrickNumber
  };

  if (nextTrickNumber === 13) {
    newState = updateStateWithScores(newState);
  }

  return { ok: true, state: newState };
}

module.exports = { createInitialState, startNewRound, executePass, playCard, resolveTrick };
