import React from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../hooks/useAuth';
import { useSocket } from '../hooks/useSocket';

export default function ResultsPage() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const socket = useSocket();

  if (!state || !state.finalScores) {
    return (
      <div className="results-page">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card-gold results-card"
        >
          <h3 className="overlay-title">Game Session Ended</h3>
          <p className="pass-hint" style={{ marginBottom: '24px' }}>
            Session data is no longer available.
          </p>
          <Link to="/lobby" className="btn btn-primary btn-full">Back to Lobby</Link>
        </motion.div>
      </div>
    );
  }

  const { finalScores, winner } = state;
  const sortedScores = [...finalScores].sort((a, b) => a.score - b.score);
  const maxScore = Math.max(...sortedScores.map(entry => entry.score), 1);

  const handlePlayAgain = () => {
    if (!socket?.connected) return navigate('/lobby');
    socket.emit('CREATE_ROOM', { name: `${user?.displayName || user?.username}'s Room`, botDifficulty: 'MEDIUM', maxSpectators: 10 });
    socket.once('ROOM_CREATED', ({ roomId }) => navigate(`/room/${roomId}`, { state: { alreadyJoined: true } }));
  };

  return (
    <div className="results-page">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 40 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 25 }}
        className="glass-card-gold results-card"
        style={{ maxWidth: '460px', padding: '48px 40px' }}
      >
        <div className="confetti-layer" aria-hidden="true">
          {Array.from({ length: 14 }).map((_, i) => <span key={i} />)}
        </div>
        <div className="results-trophy">🏆</div>
        <h1 className="results-headline">{winner.name} Wins!</h1>
        <div className="results-winner-name">
          Lowest score takes the table
        </div>

        <div className="score-rows" style={{ marginBottom: '40px' }}>
          {sortedScores.map((entry, idx) => (
            <motion.div 
              key={entry.id}
              initial={{ x: -20, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.4 + idx * 0.15 }}
              className={`score-row-item ${entry.id === winner.id ? 'is-winner' : ''}`}
            >
              <div className="score-medal">
                {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '🎗️'}
              </div>
              <div className="score-player">
                {entry.name}
              </div>
              <div className="score-points">
                {entry.score} <span style={{ fontSize: '0.7rem', opacity: 0.6 }}>PTS</span>
              </div>
              <div className="score-bar"><span style={{ width: `${Math.max(8, (entry.score / maxScore) * 100)}%` }} /></div>
            </motion.div>
          ))}
        </div>

        <div className="results-btns">
          <button 
            className="btn btn-primary btn-lg btn-full" 
            onClick={handlePlayAgain}
          >
            Play Again ▶
          </button>
          <Link to={`/profile/${user?.username}`} className="btn btn-secondary btn-lg btn-full">View Profile</Link>
        </div>
        
        <div style={{ marginTop: '20px' }}>
          <Link to="/lobby" className="btn btn-ghost btn-sm" style={{ border: 'none' }}>
            Back to Lobby
          </Link>
        </div>
      </motion.div>
    </div>
  );
}
