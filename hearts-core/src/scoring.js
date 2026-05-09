/**
 * src/scoring.js
 * Pure functions for score calculation.
 */

function calculateRoundScores(players) {
  let moonShooterIndex = -1;
  
  const rawScores = players.map((p, i) => {
    let score = 0;
    p.capturedCards.forEach(c => {
      if (c.endsWith('H')) score += 1;
      if (c === 'QS') score += 13;
    });
    if (score === 26) moonShooterIndex = i;
    return score;
  });

  if (moonShooterIndex !== -1) {
    return players.map((_, i) => (i === moonShooterIndex ? 0 : 26));
  }
  
  return rawScores;
}

function updateStateWithScores(state) {
  const roundScores = calculateRoundScores(state.players);
  const moonShooterIndex = roundScores.findIndex(score => score === 0) !== -1 && roundScores.filter(score => score === 26).length === 3
    ? roundScores.findIndex(score => score === 0)
    : -1;
  const shootTheMoon = moonShooterIndex !== -1;
  
  const players = state.players.map((p, i) => ({
    ...p,
    roundScore: roundScores[i],
    totalScore: p.totalScore + roundScores[i],
    shotMoon: i === moonShooterIndex
  }));

  const isGameOver = players.some(p => p.totalScore >= 100);

  return {
    ...state,
    players,
    roundScores: players.map((p, i) => ({ id: p.id, points: roundScores[i] })),
    shootTheMoon,
    phase: isGameOver ? 'GAME_OVER' : 'ROUND_END'
  };
}

module.exports = { calculateRoundScores, updateStateWithScores };
