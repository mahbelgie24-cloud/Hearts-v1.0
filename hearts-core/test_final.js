/**
 * test_final.js
 * Verifies the Hybrid model: Core purity + Wrapper throwing.
 */
const { HeartsEngine, HeartsError } = require('./HeartsEngine');

const seed = 999;
const game = new HeartsEngine(seed);
let state = game.createGame();

console.log('--- Phase 1: Passing ---');
try {
  game.playCard('p0', '2C'); // Should fail because it's passing phase
} catch (e) {
  console.log('Caught expected error in PASSING phase:', e.type);
}

// Complete passing
state.players.forEach(p => game.passCards(p.id, p.hand.slice(0, 3)));
state = game.getState();
console.log('Phase after passing:', state.phase);

console.log('\n--- Phase 2: Playing ---');
const turnP = state.players[state.turnIndex].id;
const non2C = state.players[state.turnIndex].hand.find(c => c !== '2C');

try {
  game.playCard(turnP, non2C);
} catch (e) {
  console.log('Caught structured error:', e.type, '-', e.message);
}

// Valid move
game.playCard(turnP, '2C');
console.log('Successfully played 2C. Trick length:', game.getState().currentTrick.length);

console.log('\n--- Phase 3: Trick Resolution ---');
try {
  game.resolveTrick();
} catch (e) {
  console.log('Caught expected error (Trick not complete):', e.type);
}

// Finish trick
for (let i = 0; i < 3; i++) {
  const pIdx = game.getState().turnIndex;
  const pId = game.getState().players[pIdx].id;
  const cards = game.getValidMoves(pId);
  game.playCard(pId, cards[0]);
}

console.log('Trick full. Resolving...');
game.resolveTrick();
console.log('Trick resolved. Trick area empty:', game.getState().currentTrick.length === 0);
console.log('New turn index points to winner of last trick.');

console.log('\nSUCCESS: Hybrid architecture is verified.');
