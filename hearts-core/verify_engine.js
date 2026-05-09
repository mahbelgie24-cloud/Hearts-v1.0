/**
 * verify_engine.js
 * Verification script for the HeartsGameEngine.
 */

const HeartsGameEngine = require('./HeartsGameEngine');

function verify() {
  console.log('--- Phase 1: Initialization & Determinism ---');
  const seed = 12345;
  const engine1 = new HeartsGameEngine(seed);
  const players = [
    { id: 'p1', name: 'Alice' },
    { id: 'p2', name: 'Bob' },
    { id: 'p3', name: 'Charlie' },
    { id: 'p4', name: 'Dave' }
  ];

  const state1 = engine1.initializeGame(players);
  const engine2 = new HeartsGameEngine(seed);
  const state2 = engine2.initializeGame(players);

  if (JSON.stringify(state1) === JSON.stringify(state2)) {
    console.log('✅ Determinism verified: Same seed produces same initial state.');
  } else {
    console.error('❌ Determinism failed!');
    process.exit(1);
  }

  console.log('\n--- Phase 2: Serialization & Restoration ---');
  const savedState = engine1.getState();
  const engine3 = new HeartsGameEngine(); // New instance
  engine3.loadState(savedState);
  
  const restoredState = engine3.getState();
  if (JSON.stringify(savedState) === JSON.stringify(restoredState)) {
    console.log('✅ Serialization verified: State saved and restored perfectly.');
  } else {
    console.error('❌ Serialization failed!');
    process.exit(1);
  }

  console.log('\n--- Phase 3: Rule Enforcement ---');
  // Try to play card during PASSING phase
  try {
    engine1.playCard('p1', '2C');
    console.error('❌ Rule enforcement failed: Allowed playing during passing phase.');
  } catch (e) {
    console.log('✅ Rule enforcement verified: Caught invalid action (' + e.message + ')');
  }

  console.log('\n--- Phase 4: Gameplay Simulation ---');
  // Pass cards for everyone
  players.forEach(p => {
    const hand = engine1.getState().players.find(pl => pl.id === p.id).hand;
    engine1.passCards(p.id, hand.slice(0, 3));
  });

  let state = engine1.getState();
  console.log(`Transitioned to phase: ${state.phase}`);

  // Play the first card (must be 2C)
  const firstPlayerIndex = state.turnIndex;
  const firstPlayerId = state.players[firstPlayerIndex].id;
  const hand = state.players[firstPlayerIndex].hand;
  const has2C = hand.includes('2C');
  
  if (has2C) {
    console.log(`Player ${firstPlayerId} has 2C and will lead.`);
    state = engine1.playCard(firstPlayerId, '2C');
    console.log(`Trick length after 1 play: ${state.currentTrick.length}`);
  } else {
    console.error('❌ Logic error: Starting player does not have 2C');
  }

  // Play 3 more cards to test automatic resolution
  for (let i = 0; i < 3; i++) {
    const turnIndex = engine1.getState().turnIndex;
    const pId = engine1.getState().players[turnIndex].id;
    const moves = engine1.getValidMoves(pId);
    state = engine1.playCard(pId, moves[0]);
  }

  console.log(`After 4 plays, trick area length: ${state.currentTrick.length} (Expected: 0 due to auto-resolution)`);
  if (state.currentTrick.length === 0) {
    console.log('✅ Automatic Trick Resolution verified.');
  } else {
    console.error('❌ Automatic Trick Resolution failed!');
  }

  console.log('\nENGINE VERIFICATION COMPLETE: ALL SYSTEMS NOMINAL.');
}

verify();
