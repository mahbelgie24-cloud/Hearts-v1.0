/**
 * HeartsGameEngine.js
 * A fully isolated, deterministic, and serializable Game Engine for Hearts.
 */

const { createInitialState, startNewRound, executePass, playCard, resolveTrick } = require('./src/engine');
const { getValidMoves, validateMove } = require('./src/rules');

class HeartsGameEngine {
  #state;

  constructor(seed = Date.now()) {
    this.#state = createInitialState(seed);
    this.#state.sequenceId = 0;
  }

  /**
   * Initializes the game with an array of player objects.
   * @param {Array} players - Array of { id, name }
   */
  initializeGame(players) {
    if (players.length !== 4) {
      throw new Error('Hearts requires exactly 4 players');
    }

    // Map provided players to internal structure
    this.#state.players = players.map(p => ({
      id: p.id,
      name: p.name || p.id,
      hand: [],
      capturedCards: [],
      cardsToPass: [],
      roundScore: 0,
      totalScore: 0
    }));

    const result = startNewRound(this.#state);
    this.#state = result.state;
    this.#state.sequenceId = 1;
    return this.getState();
  }

  /**
   * Restores the engine from a serialized state object.
   * @param {Object} state 
   */
  loadState(state) {
    this.#state = JSON.parse(JSON.stringify(state));
    if (this.#state.sequenceId === undefined) this.#state.sequenceId = 0;
  }

  /**
   * Returns a deep clone of the current game state.
   * Includes validMoves for the current player for convenience.
   */
  getState() {
    const state = JSON.parse(JSON.stringify(this.#state));
    const currentPlayerId = state.turnIndex !== -1 ? state.players[state.turnIndex].id : null;
    
    if (currentPlayerId) {
      state.validMoves = this.getValidMoves(currentPlayerId);
    } else {
      state.validMoves = [];
    }

    return state;
  }

  #incrementSequence() {
    this.#state.sequenceId++;
  }

  /**
   * Handle card passing phase.
   */
  passCards(playerId, cards) {
    if (this.#state.phase !== 'PASSING') {
      throw new Error('Invalid phase: Not in PASSING phase');
    }

    const player = this.#state.players.find(p => p.id === playerId);
    if (!player) throw new Error(`Player ${playerId} not found`);
    if (cards.length !== 3) throw new Error('Must pass exactly 3 cards');
    if (new Set(cards).size !== 3) throw new Error('Passed cards must be unique');
    if (!cards.every(card => player.hand.includes(card))) {
      throw new Error('Cannot pass cards not in your hand');
    }

    // Update player's selection immutably
    this.#state.players = this.#state.players.map(p => 
      p.id === playerId ? { ...p, cardsToPass: [...cards] } : p
    );

    this.#incrementSequence();

    // If all players have selected cards, execute the pass automatically
    const readyCount = this.#state.players.filter(p => p.cardsToPass.length === 3).length;
    if (readyCount === 4) {
      const result = executePass(this.#state);
      this.#state = result.state;
      this.#incrementSequence();
    }

    return this.getState();
  }

  /**
   * Plays a card for the given player.
   * NO longer resolves tricks automatically to allow UI to show the 4th card.
   */
  playCard(playerId, card) {
    const result = playCard(this.#state, playerId, card);
    
    if (!result.ok) {
      // Throw ONLY the friendly message, not the internal type
      throw new Error(result.error.message);
    }

    this.#state = result.state;
    this.#incrementSequence();
    return this.getState();
  }

  /**
   * Explicitly resolves the current trick.
   */
  resolveTrick() {
    if (this.#state.currentTrick.length !== 4) {
      throw new Error('TRICK_NOT_COMPLETE: Cannot resolve yet');
    }
    const resolution = resolveTrick(this.#state);
    if (resolution.ok) {
      this.#state = resolution.state;
      this.#incrementSequence();
    }
    return this.getState();
  }

  /**
   * Get all valid cards a player can play right now.
   */
  getValidMoves(playerId) {
    return getValidMoves(this.#state, playerId);
  }

  /**
   * For cases where the round ended and we need to move to the next.
   */
  nextRound() {
    if (this.#state.phase !== 'ROUND_END') {
      throw new Error('Round has not ended yet');
    }
    const result = startNewRound(this.#state);
    this.#state = result.state;
    this.#incrementSequence();
    return this.getState();
  }
}

module.exports = HeartsGameEngine;
