/**
 * HeartsEngine.js
 * Production-grade Class Wrapper (Hybrid Model).
 * Manages state persistence and throws structured errors.
 */
const core = require('./src/engine');
const { getValidMoves, validateMove } = require('./src/rules');

class HeartsError extends Error {
  constructor(type, message) {
    super(message);
    this.name = 'HeartsError';
    this.type = type;
  }
}

class HeartsEngine {
  #state;

  constructor(seed) {
    this.#state = core.createInitialState(seed);
  }

  getState() {
    return JSON.parse(JSON.stringify(this.#state));
  }

  createGame() {
    const result = core.startNewRound(this.#state);
    if (!result.ok) throw new HeartsError(result.error.type, result.error.message);
    this.#state = result.state;
    return this.getState();
  }

  passCards(playerId, cards) {
    if (this.#state.phase !== 'PASSING') {
      throw new HeartsError('INVALID_PHASE', 'Not in passing phase');
    }

    const playerIndex = this.#state.players.findIndex(p => p.id === playerId);
    if (playerIndex === -1) throw new HeartsError('PLAYER_NOT_FOUND', `Player ${playerId} not found`);
    if (cards.length !== 3) throw new HeartsError('INVALID_COUNT', 'Must pass exactly 3 cards');
    if (new Set(cards).size !== 3) throw new HeartsError('INVALID_CARDS', 'Cards must be unique');

    const player = this.#state.players[playerIndex];
    if (!cards.every(c => player.hand.includes(c))) {
      throw new HeartsError('INVALID_CARDS', 'Player does not possess these cards');
    }

    // Update player's selection immutably
    this.#state = {
      ...this.#state,
      players: this.#state.players.map(p => 
        p.id === playerId ? { ...p, cardsToPass: [...cards] } : p
      )
    };

    // Check if ALL 4 players have selected 3 cards
    const readyCount = this.#state.players.filter(p => p.cardsToPass.length === 3).length;
    
    if (readyCount === 4) {
      const result = core.executePass(this.#state);
      this.#state = result.state;
    }

    return this.getState();
  }

  playCard(playerId, card) {
    const result = core.playCard(this.#state, playerId, card);
    if (!result.ok) {
      throw new HeartsError(result.error.type, result.error.message);
    }
    this.#state = result.state;
    return this.getState();
  }

  resolveTrick() {
    const result = core.resolveTrick(this.#state);
    if (!result.ok) {
      throw new HeartsError(result.error.type, result.error.message);
    }
    this.#state = result.state;
    return this.getState();
  }

  nextRound() {
    if (this.#state.phase !== 'ROUND_END') {
      throw new HeartsError('INVALID_PHASE', 'Round has not ended yet');
    }
    const result = core.startNewRound(this.#state);
    this.#state = result.state;
    return this.getState();
  }

  getValidMoves(playerId) {
    return getValidMoves(this.#state, playerId);
  }

  validateMove(playerId, card) {
    return validateMove(this.#state, playerId, card);
  }
}

module.exports = { HeartsEngine, HeartsError };
