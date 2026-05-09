/**
 * test_ai_game.js
 * A full simulation of a Hearts round where AI plays against itself.
 * This demonstrates how the AI interacts with the core engine.
 */
const { HeartsEngine } = require('./HeartsEngine');
const { HeartsAI } = require('./src/ai');

const game = new HeartsEngine(Date.now());
let state = game.createGame();

console.log('--- STARTING AI VS AI GAME ---');
console.log('Phase:', state.phase);

// 1. Passing Phase
if (state.phase === 'PASSING') {
  console.log('\n--- PASSING PHASE ---');
  state.players.forEach(p => {
    const cardsToPass = HeartsAI.pickCardsToPass(p.hand);
    console.log(`Player ${p.id} passes:`, cardsToPass);
    state = game.passCards(p.id, cardsToPass);
  });
}

// 2. Play 13 Tricks
console.log('\n--- PLAYING PHASE ---');
for (let trick = 1; trick <= 13; trick++) {
  console.log(`\nTrick #${trick}:`);
  
  for (let i = 0; i < 4; i++) {
    const turnIndex = game.getState().turnIndex;
    const player = game.getState().players[turnIndex];
    
    // AI decides what to play
    const card = HeartsAI.pickCardToPlay(game.getState(), player.id, 'MEDIUM');
    
    console.log(`  Player ${player.id} plays: ${card}`);
    state = game.playCard(player.id, card);
  }

  // Resolve Trick
  state = game.resolveTrick();
  const winner = state.players[state.turnIndex];
  console.log(`>> Trick won by: ${winner.id}`);
}

console.log('\n--- ROUND SUMMARY ---');
state.players.forEach(p => {
  console.log(`Player ${p.id} Round Score: ${p.roundScore}`);
});

console.log('\nGame Phase:', state.phase);
if (state.phase === 'ROUND_END') {
  console.log('Round completed successfully. Ready for next round.');
}
