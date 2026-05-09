/**
 * simulate_game.js
 * Simulation script for the HeartsEngine.
 */

const { HeartsEngine } = require('./HeartsEngine');

const game = new HeartsEngine();
console.log('--- Initializing Game ---');
let state = game.createGame();

console.log('Phase:', state.phase);
console.log('Pass Direction:', state.passDirection);

// 1. Simulate Passing Phase
if (state.phase === 'PASSING') {
  console.log('\n--- Executing Passing Phase ---');
  state.players.forEach(player => {
    const toPass = player.hand.slice(0, 3);
    console.log(`Player ${player.id} passing:`, toPass);
    state = game.passCards(player.id, toPass);
  });
}

console.log('\nNew Phase:', state.phase);
console.log('Starting Player Index:', state.turnIndex);

// 2. Simulate First Move (Must be 2C)
const currentPlayer = state.players[state.turnIndex];
console.log(`\n--- First Trick Lead (Player ${currentPlayer.id}) ---`);

try {
  const invalidCard = currentPlayer.hand.find(c => c !== '2C');
  console.log(`Attempting invalid lead with ${invalidCard}...`);
  game.playCard(currentPlayer.id, invalidCard);
} catch (e) {
  console.log('Caught expected error:', e.message);
}

console.log('Playing 2 of Clubs correctly...');
state = game.playCard(currentPlayer.id, '2C');
console.log('Current Trick:', state.currentTrick);

// 3. Simulate rest of first trick
console.log('\n--- Completing First Trick ---');
for (let i = 0; i < 3; i++) {
  const pId = state.players[state.turnIndex].id;
  const validMoves = game.getValidMoves(pId);
  const card = validMoves[0];
  console.log(`Player ${pId} plays: ${card}`);
  state = game.playCard(pId, card);
}

console.log('\nTrick Finished. Phase:', state.phase);
state = game.resolveTrick();
console.log('Winner of first trick leads next. New Turn Index:', state.turnIndex);
