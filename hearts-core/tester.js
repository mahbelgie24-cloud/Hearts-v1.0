
const HeartsGameEngine = require('./HeartsGameEngine');
console.log('\n--- Phase 6: Turn Enforcement ---');

const engine = new HeartsGameEngine(123);
const players = [
    { id: 'p1' },
{ id: 'p2' },
{ id: 'p3' },
{ id: 'p4' }
];

engine.initializeGame(players);

// خلّي لاعب غير دوره يلعب
try {
    engine.playCard('p2', '2C');
    console.error('❌ Played out of turn!');
} catch (e) {
    console.log('✅ Turn correctly enforced');
}


