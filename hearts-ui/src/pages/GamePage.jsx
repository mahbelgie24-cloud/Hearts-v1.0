import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../hooks/useAuth';
import { useSocket } from '../hooks/useSocket';

/**
 * GamePage Implementation - AAA UX & Elite Design Refactor
 */

export default function GamePage() {
  const { id: roomId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const socket = useSocket();

  const [gameState, setGameState] = useState(null);
  const [selectedCards, setSelectedCards] = useState([]); 
  const [hasPassedThisRound, setHasPassedThisRound] = useState(false);
  const [roundSummary, setRoundSummary] = useState(null);
  const [toast, setToast] = useState(null);
  const [connectionLost, setConnectionLost] = useState(false);
  const [autoAdvanceCountdown, setAutoAdvanceCountdown] = useState(60);

  const gameStateRef = useRef(null);
  const heartsBrokenRef = useRef(false);

  const showToast = (message, duration = 3000) => {
    setToast(message);
    setTimeout(() => setToast(null), duration);
  };

  const formatError = (msg) => {
    if (!msg) return "";
    return msg.replace(/^ERR_/, '').replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase());
  };

  useEffect(() => {
    gameStateRef.current = gameState;
    
    // Notification filtering logic
    if (gameState?.heartsBroken && !heartsBrokenRef.current) {
      showToast("💔 Hearts have been broken!");
      heartsBrokenRef.current = true;
    }
    if (gameState && !gameState.heartsBroken) {
      heartsBrokenRef.current = false;
    }
  }, [gameState]);

  useEffect(() => {
    if (!gameState) return;
    if (gameState.phase !== 'ROUND_END') return;
    if (roundSummary) return;

    const fallbackScores = gameState.players.map((p) => ({
      id: p.id,
      name: p.name,
      points: p.roundScore || 0
    }));
    setRoundSummary({
      scores: fallbackScores,
      shootTheMoon: Boolean(gameState.shootTheMoon)
    });
  }, [gameState, roundSummary]);

  useEffect(() => {
    if (!roundSummary) {
      setAutoAdvanceCountdown(60);
      return;
    }
    const timer = setInterval(() => {
      setAutoAdvanceCountdown(value => Math.max(0, value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [roundSummary]);

  useEffect(() => {
    if (!socket) return;

    socket.on('GAME_STATE_UPDATE', (state) => {
      setGameState(state);
      if (state.phase === 'PASSING' || state.phase === 'PLAYING') {
        setHasPassedThisRound(false);
        setSelectedCards([]);
      }
      if (state.phase !== 'ROUND_END') {
        setRoundSummary(null);
      }
    });

    socket.on('ROUND_ENDED', ({ scores, shootTheMoon }) => {
      const normalizedScores = (scores || []).map((s) => ({
        ...s,
        points: Number.isFinite(s.points) ? s.points : 0
      }));
      setRoundSummary({ scores: normalizedScores, shootTheMoon });
    });

    socket.on('GAME_OVER', ({ finalScores, winner }) => {
      const currentPlayers = gameStateRef.current?.players || [];
      const enrichedScores = finalScores.map(entry => ({
        ...entry,
        name: currentPlayers.find(p => p.id === entry.id)?.name || entry.id
      }));
      const enrichedWinner = {
        ...winner,
        name: currentPlayers.find(p => p.id === winner.id)?.name || winner.id
      };
      navigate(`/results/${roomId}`, { 
        state: { finalScores: enrichedScores, winner: enrichedWinner } 
      });
    });

    socket.on('ERROR', ({ code, message }) => {
      const displayMsg = formatError(code || message);
      if (['NOT_YOUR_TURN', 'INVALID_MOVE', 'HEARTS_NOT_BROKEN', 'MUST_FOLLOW_SUIT'].includes(code)) {
        showToast(`🚫 ${displayMsg}`);
      } else {
        console.error(`[Game Error] ${code}:`, message);
      }
    });

    const handleDisconnect = () => {
      setConnectionLost(true);
      showToast('Connection lost. Reconnecting...', 5000);
    };
    const handleConnect = () => {
      setConnectionLost(false);
      socket.emit('GET_ROOM_STATE', { roomId });
    };
    socket.on('disconnect', handleDisconnect);
    socket.on('connect', handleConnect);

    socket.emit('GET_ROOM_STATE', { roomId });

    return () => {
      socket.off('GAME_STATE_UPDATE');
      socket.off('ROUND_ENDED');
      socket.off('GAME_OVER');
      socket.off('ERROR');
      socket.off('disconnect', handleDisconnect);
      socket.off('connect', handleConnect);
    };
    
  }, [socket, roomId, navigate]);

  if (!gameState) return <div className="loading">Syncing game state...</div>;

  const SUIT_ORDER = { 'C': 0, 'D': 1, 'S': 2, 'H': 3 };
  const RANK_ORDER = { 'A': 14, 'K': 13, 'Q': 12, 'J': 11, '10': 10, '9': 9, '8': 8, '7': 7, '6': 6, '5': 5, '4': 4, '3': 3, '2': 2 };

  const sortHand = (hand) => {
    return [...hand].sort((a, b) => {
      const suitA = a.slice(-1);
      const suitB = b.slice(-1);
      if (suitA !== suitB) return SUIT_ORDER[suitA] - SUIT_ORDER[suitB];
      const valA = RANK_ORDER[a.slice(0, -1)];
      const valB = RANK_ORDER[b.slice(0, -1)];
      // Sort in ascending order (2 on left, Ace on right)
      return valA - valB;
    });
  };

  const myHand = sortHand(gameState.yourHand || []);
  const validMoves = gameState.validMoves || [];
  const isMyTurn = gameState.turnIndex !== -1 && gameState.players[gameState.turnIndex]?.id === user?.id;
  const isPassing = gameState.phase === 'PASSING';

  const handleCardClick = (card) => {
    if (isPassing && !hasPassedThisRound) {
      setSelectedCards(prev => 
        prev.includes(card) ? prev.filter(c => c !== card) : (prev.length < 3 ? [...prev, card] : prev)
      );
    } else if (isMyTurn && validMoves.includes(card)) {
      socket.emit('PLAY_CARD', { roomId, card });
    }
  };

  const handleConfirmPass = () => {
    if (selectedCards.length === 3) {
      socket.emit('PASS_CARDS', { roomId, cards: selectedCards });
      setSelectedCards([]);
      setHasPassedThisRound(true);
    }
  };

  const getPlayerPosition = (index) => {
    const myIndex = gameState.players.findIndex(p => p.id === user?.id);
    if (myIndex === -1) return index; 
    return (index - myIndex + 4) % 4;
  };

  const getPlayerAvatar = (name, index) => {
    const skins = ['avatar-skin-a', 'avatar-skin-b', 'avatar-skin-c', 'avatar-skin-d'];
    return {
      initial: (name || '?').trim().charAt(0).toUpperCase(),
      skinClass: skins[index % skins.length]
    };
  };

  return (
    <div className="game-page">
      {/* ── Top Level Components ── */}
      <AnimatePresence>
        {connectionLost && (
          <div className="connection-banner">Connection lost. Reconnecting...</div>
        )}
        {toast && (
          <div className="notification-anchor">
            <motion.div 
              initial={{ opacity: 0, y: -20 }} 
              animate={{ opacity: 1, y: 0 }} 
              exit={{ opacity: 0, y: -20 }} 
              className="notification-toast"
            >
              {toast}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Live Scoreboard Widget ── */}
      <motion.div initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className="glass-card scoreboard-widget" data-testid="score-panel">
        <div className="scoreboard-title">Round {gameState.roundNumber || 1} Scores</div>
        {gameState.players.map(p => (
          <div key={p.id} className="score-entry">
            <span className="score-name">{p.name} {p.id === user?.id && '(You)'}</span>
            <span className="score-val current-round">+{p.roundScore || 0}</span>
          </div>
        ))}
      </motion.div>

      <div className="game-table">
        <div className="table-felt">
          
          {/* ── Players Positioned Around Table ── */}
          {gameState.players.map((player, idx) => {
            const pos = getPlayerPosition(idx);
            const isCurrentTurn = gameState.turnIndex === idx;
            const avatar = getPlayerAvatar(player.name, idx);
            
            return (
              <div key={player.id} className={`player-zone pos-${pos}`}>
                <div className={`player-avatar ${avatar.skinClass}`}>{avatar.initial}</div>
                <div className={`player-nameplate ${isCurrentTurn ? 'active-turn' : ''}`}>
                  <span>{player.name}</span>
                </div>
                
                {pos !== 0 && (
                  <div className="opponent-cards">
                    {Array.from({ length: player.cardCount || 0 }).map((_, i) => (
                      <div key={i} className="card-back-sm"></div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* ── Absolute Center Arena ── */}
          <div className="trick-area-arena">
            <AnimatePresence>
              {gameState.players.map((player, idx) => {
                const pos = getPlayerPosition(idx);
                const trickPlay = gameState.currentTrick.find(t => t.playerId === player.id);
                if (!trickPlay) return null;

                // Targeted coordinates for EACH position to prevent stacking
                const offsets = {
                  0: { x: "-50%", y: "40px",  rotate: 0 },   // Bottom (User)
                  1: { x: "-160px", y: "-50%", rotate: -12 }, // Left
                  2: { x: "-50%", y: "-180px", rotate: 5 },  // Top
                  3: { x: "60px",   y: "-50%", rotate: 12 }  // Right
                };

                const target = offsets[pos];

                const variants = {
                  initial: { 
                    scale: 0.2, 
                    opacity: 0, 
                    y: pos === 0 ? 300 : pos === 2 ? -300 : "-50%", 
                    x: pos === 1 ? -300 : pos === 3 ? 300 : "-50%",
                    rotate: 0
                  },
                  animate: { 
                    scale: 1, 
                    opacity: 1, 
                    y: target.y, 
                    x: target.x,
                    rotate: target.rotate,
                    transition: { type: 'spring', stiffness: 260, damping: 25 }
                  },
                  exit: { scale: 0.8, opacity: 0, transition: { duration: 0.2 } }
                };

                return (
                  <motion.div 
                    key={`${player.id}-${trickPlay.card}`}
                    variants={variants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className={`trick-slot pos-${pos}`}
                  >
                    <PlayingCard card={trickPlay.card} />
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {/* ── Action Overlays ── */}
          <AnimatePresence>
            {roundSummary && (
              <div className="overlay-center">
                <motion.div 
                  initial={{ opacity: 0, scale: 0.9, y: 30 }} 
                  animate={{ opacity: 1, scale: 1, y: 0 }} 
                  className="overlay-panel round-summary-card"
                >
                  <div className="round-summary-title">
                    {roundSummary.shootTheMoon ? '🌙 Moon Shot!' : 'Round Summary'}
                  </div>
                  <div className="round-score-grid">
                    {roundSummary.scores.map(s => (
                      <div key={s.id} className={`round-score-entry ${s.points === -26 ? 'shot-moon' : ''}`}>
                        <span className="score-player-name">{s.name}</span>
                        <div>
                          <span className="score-total-val">
                            {gameState.players.find(p=>p.id===s.id)?.totalScore || 0}
                          </span>
                          <span className="score-round-val"> (+{s.points})</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="pass-hint">Auto-advancing in {autoAdvanceCountdown}s</div>
                  <button className="btn btn-primary btn-lg btn-full" onClick={() => socket.emit('NEXT_ROUND', { roomId })}>
                    Continue Play ▶
                  </button>
                </motion.div>
              </div>
            )}
            
            {isPassing && !hasPassedThisRound && (
              <div className="overlay-center">
                <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="overlay-panel">
                  <div className="overlay-title">Passing Phase</div>
                  <div className="pass-hint">Select 3 cards to pass {gameState.passDirection}</div>
                  <div className="select-count">{selectedCards.length} / 3 selected</div>
                  {selectedCards.length === 3 && (
                    <button className="btn btn-primary btn-lg btn-full" onClick={handleConfirmPass}>
                      Confirm Pass ▶
                    </button>
                  )}
                </motion.div>
              </div>
            )}

            {isPassing && hasPassedThisRound && (
              <div className="overlay-center">
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="overlay-panel">
                  <div className="overlay-title">Cards Passed</div>
                  <div className="pass-hint">Waiting for other players to finish passing.</div>
                  <div className="spinner-sm" style={{ margin: '20px auto 0' }}></div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="my-hand" data-testid="my-hand">
        <div className="hand-fan">
          {myHand.map((card) => {
            const isSelected = selectedCards.includes(card);
            const isValid = isPassing ? !hasPassedThisRound : (isMyTurn && validMoves.includes(card));
            return (
              <motion.div
                key={card}
                layout
                className={`hand-card ${isSelected ? 'selected' : ''} ${!isValid && !isPassing ? 'invalid' : ''}`}
                data-testid="card"
                onClick={() => handleCardClick(card)}
              >
                <PlayingCard card={card} />
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PlayingCard({ card }) {
  if (!card) return null;
  const suit = card.slice(-1);
  const rank = card.slice(0, -1);
  const suitSymbols = { 'H': '♥', 'D': '♦', 'S': '♠', 'C': '♣' };
  const color = (suit === 'H' || suit === 'D') ? 'red' : 'black';
  
  return (
    <div className={`playing-card ${color}`}>
      <div className="card-tl">
        <div className="card-tl-rank">{rank}</div>
        <div className="card-suit-mini">{suitSymbols[suit]}</div>
      </div>
      <div className="card-suit-center">{suitSymbols[suit]}</div>
      <div className="card-br">
        <div className="card-tl-rank">{rank}</div>
        <div className="card-suit-mini">{suitSymbols[suit]}</div>
      </div>
    </div>
  );
}
