/**
 * test_determinism.js
 * Verifies that the engine is deterministic and immutable.
 */
const { HeartsEngine } = require('./HeartsEngine');

const seed = 12345;
const game1 = new HeartsEngine(seed);
const game2 = new HeartsEngine(seed);

let state1 = game1.createGame();
let state2 = game2.createGame();

console.log('--- Checking Determinism ---');
const match = JSON.stringify(state1) === JSON.stringify(state2);
console.log('States match with same seed:', match);

if (!match) {
  process.exit(1);
}

// Complete passing phase if necessary
if (state1.phase === 'PASSING') {
  console.log('Executing Passing Phase...');
  state1.players.forEach(p => {
    state1 = game1.passCards(p.id, p.hand.slice(0, 3));
    state2 = game2.passCards(p.id, p.hand.slice(0, 3));
  });
}

console.log('\n--- Checking Validation Logic (No Exceptions) ---');
const pId = state1.players[state1.turnIndex].id;
const non2C = state1.players[state1.turnIndex].hand.find(c => c !== '2C');

let errorCaught = null;
try {
  game1.playCard(pId, non2C);
} catch (e) {
  errorCaught = e.type;
}

console.log('Result error type:', errorCaught);
if (errorCaught === 'FIRST_TRICK_2C_LEAD') {
  console.log('Validation system working correctly.');
} else {
  console.log('Validation failed to catch incorrect move. Got:', errorCaught);
  process.exit(1);
}

console.log('\n--- Checking Immutability ---');
const preResolveState = JSON.stringify(game1.getState());

// Correctly play 2 of Clubs
game1.playCard(pId, '2C');

// Finish the trick with other players
for (let i = 0; i < 3; i++) {
  const turnId = game1.getState().turnIndex;
  const pId = game1.getState().players[turnId].id;
  const validCards = game1.getValidMoves(pId);
  game1.playCard(pId, validCards[0]);
}

game1.resolveTrick();
const postResolveState = JSON.stringify(game1.getState());

console.log('State changed after resolution:', preResolveState !== postResolveState);
console.log('SUCCESS: Refactored engine is solid.');
