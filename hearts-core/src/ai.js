/**
 * src/ai.js
 * AI Engine for Hearts.
 * Provides decision making for Passing and Playing phases.
 */

const RANK_VALUES = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14 };

class HeartsAI {
  /**
   * Decide which 3 cards to pass.
   * Strategy: Pass the most "dangerous" cards first (QS, high Hearts, then high ranks).
   */
  static pickCardsToPass(hand) {
    const sortedHand = [...hand].sort((a, b) => {
      const valA = this.#getCardDangerScore(a);
      const valB = this.#getCardDangerScore(b);
      return valB - valA; // Highest danger first
    });

    return sortedHand.slice(0, 3);
  }

  /**
   * Decide which card to play based on difficulty.
   */
  static pickCardToPlay(state, playerId, difficulty = 'MEDIUM') {
    const { getValidMoves } = require('./rules');
    const validMoves = getValidMoves(state, playerId);

    if (validMoves.length === 1) return validMoves[0];

    if (difficulty === 'EASY') {
      return this.#pickRandomMove(validMoves);
    }

    return this.#pickMediumMove(state, validMoves);
  }

  // --- Private Heuristics ---

  static #getCardDangerScore(card) {
    const rank = card.slice(0, -1);
    const suit = card.slice(-1);
    let score = RANK_VALUES[rank];

    if (card === 'QS') score += 50; // Queen of Spades is high priority to pass
    if (suit === 'H') score += 20;  // Hearts are dangerous
    
    return score;
  }

  static #pickRandomMove(moves) {
    const randomIndex = Math.floor(Math.random() * moves.length);
    return moves[randomIndex];
  }

  static #pickMediumMove(state, moves) {
    const isLeading = state.currentTrick.length === 0;
    const leadSuit = state.leadSuit;

    if (isLeading) {
      // Strategy: Lead a low card, preferably not a Heart unless necessary
      const nonHearts = moves.filter(m => !m.endsWith('H'));
      const candidates = nonHearts.length > 0 ? nonHearts : moves;
      
      // Sort by rank ascending (play lowest first)
      return candidates.sort((a, b) => RANK_VALUES[a.slice(0, -1)] - RANK_VALUES[b.slice(0, -1)])[0];
    } else {
      // Strategy: Try to stay below the current highest card if it's a point trick, 
      // or dump points if we are void.
      const trickContainsPoints = state.currentTrick.some(t => t.card.endsWith('H') || t.card === 'QS');
      
      // Find the highest card of the lead suit played so far
      let highestInTrick = 0;
      state.currentTrick.forEach(t => {
        if (t.card.endsWith(leadSuit)) {
          const val = RANK_VALUES[t.card.slice(0, -1)];
          if (val > highestInTrick) highestInTrick = val;
        }
      });

      const cardsInSuit = moves.filter(m => m.endsWith(leadSuit));
      
      if (cardsInSuit.length > 0) {
        // We have the lead suit. Try to play the highest card that is BELOW the current winner
        const belowWinner = cardsInSuit.filter(c => RANK_VALUES[c.slice(0, -1)] < highestInTrick)
                                      .sort((a, b) => RANK_VALUES[b.slice(0, -1)] - RANK_VALUES[a.slice(0, -1)]);
        
        if (belowWinner.length > 0) return belowWinner[0];
        
        // If we must win, play the lowest card to "save" high cards for later, 
        // OR play highest if we want to drain others (Medium keeps it simple: play lowest)
        return cardsInSuit.sort((a, b) => RANK_VALUES[a.slice(0, -1)] - RANK_VALUES[b.slice(0, -1)])[0];
      } else {
        // We are VOID! Dump the most dangerous card
        return moves.sort((a, b) => this.#getCardDangerScore(b) - this.#getCardDangerScore(a))[0];
      }
    }
  }
}

module.exports = { HeartsAI };
