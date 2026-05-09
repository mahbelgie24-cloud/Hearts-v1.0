/**
 * src/rules.js
 * Pure functions for Hearts game rules and validation.
 */

const VALIDATION_TYPES = {
  SUCCESS: 'SUCCESS',
  NOT_YOUR_TURN: 'NOT_YOUR_TURN',
  MUST_FOLLOW_SUIT: 'MUST_FOLLOW_SUIT',
  HEARTS_NOT_BROKEN: 'HEARTS_NOT_BROKEN',
  FIRST_TRICK_2C_LEAD: 'FIRST_TRICK_2C_LEAD',
  FIRST_TRICK_NO_POINTS: 'FIRST_TRICK_NO_POINTS',
  INVALID_CARD: 'INVALID_CARD',
  TRICK_FULL: 'TRICK_FULL'
};

const ERROR_MESSAGES = {
  [VALIDATION_TYPES.NOT_YOUR_TURN]: "It's not your turn",
  [VALIDATION_TYPES.MUST_FOLLOW_SUIT]: "You must follow suit",
  [VALIDATION_TYPES.HEARTS_NOT_BROKEN]: "Hearts have not been broken yet",
  [VALIDATION_TYPES.FIRST_TRICK_2C_LEAD]: "First trick must lead with 2 of Clubs",
  [VALIDATION_TYPES.FIRST_TRICK_NO_POINTS]: "Cannot play points on the first trick",
  [VALIDATION_TYPES.INVALID_CARD]: "You don't have that card",
  [VALIDATION_TYPES.TRICK_FULL]: "The trick is full, resolve it first"
};

function validateMove(state, playerId, card) {
  const player = state.players.find(p => p.id === playerId);
  const playerIndex = state.players.findIndex(p => p.id === playerId);
  
  if (state.currentTrick.length >= 4) {
    return { valid: false, type: VALIDATION_TYPES.TRICK_FULL, message: ERROR_MESSAGES[VALIDATION_TYPES.TRICK_FULL] };
  }

  if (playerIndex !== state.turnIndex) {
    return { valid: false, type: VALIDATION_TYPES.NOT_YOUR_TURN, message: ERROR_MESSAGES[VALIDATION_TYPES.NOT_YOUR_TURN] };
  }

  if (!player.hand.includes(card)) {
    return { valid: false, type: VALIDATION_TYPES.INVALID_CARD, message: ERROR_MESSAGES[VALIDATION_TYPES.INVALID_CARD] };
  }

  const cardSuit = card.slice(-1);
  const isFirstTrick = state.trickNumber === 0;
  const isFirstLead = state.currentTrick.length === 0;

  // 1. First trick lead must be 2nd of Clubs
  if (isFirstTrick && isFirstLead && card !== '2C') {
    return { valid: false, type: VALIDATION_TYPES.FIRST_TRICK_2C_LEAD, message: ERROR_MESSAGES[VALIDATION_TYPES.FIRST_TRICK_2C_LEAD] };
  }

  // 2. No points on first trick unless player has ONLY points
  if (isFirstTrick && (cardSuit === 'H' || card === 'QS')) {
    const hasNonPoints = player.hand.some(c => !c.endsWith('H') && c !== 'QS');
    if (hasNonPoints) {
      return { valid: false, type: VALIDATION_TYPES.FIRST_TRICK_NO_POINTS, message: ERROR_MESSAGES[VALIDATION_TYPES.FIRST_TRICK_NO_POINTS] };
    }
  }

  // 3. Follow suit
  if (state.leadSuit && cardSuit !== state.leadSuit) {
    const hasLeadSuit = player.hand.some(c => c.endsWith(state.leadSuit));
    if (hasLeadSuit) {
      return { valid: false, type: VALIDATION_TYPES.MUST_FOLLOW_SUIT, message: ERROR_MESSAGES[VALIDATION_TYPES.MUST_FOLLOW_SUIT] };
    }
  }

  // 4. Breaking hearts
  if (isFirstLead && cardSuit === 'H' && !state.heartsBroken) {
    const onlyHearts = player.hand.every(c => c.endsWith('H'));
    if (!onlyHearts) {
      return { valid: false, type: VALIDATION_TYPES.HEARTS_NOT_BROKEN, message: ERROR_MESSAGES[VALIDATION_TYPES.HEARTS_NOT_BROKEN] };
    }
  }

  return { valid: true, type: VALIDATION_TYPES.SUCCESS };
}

function getValidMoves(state, playerId) {
  const player = state.players.find(p => p.id === playerId);
  if (!player) return [];
  return player.hand.filter(card => validateMove(state, playerId, card).valid);
}

module.exports = { validateMove, getValidMoves, VALIDATION_TYPES };
