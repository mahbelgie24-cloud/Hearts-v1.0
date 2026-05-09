import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../hooks/useAuth';
import { useSocket } from '../hooks/useSocket';

export default function RoomPage() {
  const { id: roomId } = useParams();
  const location = useLocation();
  const [room, setRoom] = useState(null);
  const { user } = useAuth();
  const navigate = useNavigate();
  const socket = useSocket();

  useEffect(() => {
    if (!socket) return;

    const { alreadyJoined } = location.state || {};
    
    console.log('[Room] Socket ready, fetching state...', { alreadyJoined });
    
    if (alreadyJoined) {
      socket.emit('GET_ROOM_STATE', { roomId });
    } else {
      socket.emit('JOIN_ROOM', { roomId });
    }

    socket.on('ROOM_UPDATE', ({ room }) => {
      console.log('[Room] Room updated:', room.status);
      setRoom(room);
    });

    socket.on('GAME_STATE_UPDATE', (state) => {
      console.log('🃏 GAME_STATE_UPDATE received:', state?.phase);
      navigate(`/game/${roomId}`);
    });

    socket.on('ERROR', ({ code, message }) => {
      console.error(`❌ Socket error [${code}]:`, message);
      alert(message);
      if (code !== 'START_FAILED') {
        navigate('/lobby');
      }
    });

    return () => {
      socket.off('ROOM_UPDATE');
      socket.off('GAME_STATE_UPDATE');
      socket.off('ERROR');
    };
  }, [socket, roomId, navigate, location.state]);

  const handleStartGame = () => {
    if (!socket) return;
    console.log('🎮 START_GAME clicked', { roomId, userId: user?.id });
    socket.emit('START_GAME', { roomId });
  };

  const handleLeave = () => {
    navigate('/lobby');
  };

  const handleJoinSlot = () => {
    if (!socket) return;
    socket.emit('JOIN_ROOM', { roomId });
  };

  if (!room) return <div className="loading">Entering Room...</div>;

  const isHost = room.hostId === user?.id;
  const isParticipant = room.slots.some(s => s.playerId === user?.id);
  const emptySlotsCount = room.slots.filter(s => s.type === 'empty').length;
  const filledSlotsCount = room.slots.length - emptySlotsCount;
  const isReady = filledSlotsCount === 4;

  return (
    <div className="room-page">
      <header className="room-header">
        <button className="btn btn-ghost btn-sm danger-link" onClick={handleLeave}>Leave Room</button>
        <div className="room-title-stack">
          <h2 className="room-header-title">♥ {room.name || roomId.slice(0, 8)}</h2>
          <span className={isReady ? 'ready-banner' : 'room-status-line'}>
            {isReady ? 'All players ready!' : `Waiting for players (${filledSlotsCount}/4)`}
          </span>
        </div>
        <div className="room-settings-pill">{room.settings?.botDifficulty || 'MEDIUM'} bots · {room.settings?.maxSpectators ?? 10} spectators</div>
      </header>

      <main className="room-body">
        <div className="slots-grid">
          {room.slots.map((slot, index) => (
            <motion.div 
              key={index}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: index * 0.05 }}
              className={`glass-card slot-card ${slot.type}${!isParticipant && slot.type === 'empty' ? ' joinable' : ''}`}
              data-testid="player-slot"
              onClick={() => { if (!isParticipant && slot.type === 'empty') handleJoinSlot(); }}
            >
              <div className="slot-num">Player {index + 1}</div>
              
              {slot.type === 'empty' ? (
                <div className="slot-waiting">
                  {!isParticipant ? (
                    <button className="btn btn-secondary btn-sm">Join Slot</button>
                  ) : (
                    <>
                      <div className="pulse-ring"></div>
                      <span>Waiting…</span>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className={`slot-avatar seat-${index}`}>
                    {slot.type === 'bot' ? 'B' : (slot.playerName || '?').charAt(0).toUpperCase()}
                  </div>
                  <div className="slot-name">{slot.playerName}</div>
                  <div className="slot-meta">
                    {slot.playerId === room.hostId && (
                      <span className="badge-host">HOST</span>
                    )}
                    {slot.type === 'bot' && <span className="badge-bot">BOT</span>}
                    <span className={slot.connected ? 'badge-online' : 'badge-offline'} />
                  </div>
                </>
              )}
            </motion.div>
          ))}
        </div>

        {(room.spectators?.length > 0 || room.settings?.maxSpectators > 0) && (
          <div className="glass-card spectator-strip">
            👁 Spectators: {room.spectators?.length || 0}/{room.settings?.maxSpectators ?? 10}
          </div>
        )}

        <div className="room-footer">
          {!isParticipant ? (
            <div className="room-waiting-text">
              <span>You are spectating. Click an empty slot to join the game!</span>
            </div>
          ) : isHost ? (
            <div className="room-start-area">
              <button 
                className="btn btn-primary btn-lg"
                data-testid="start-game-btn"
                onClick={handleStartGame}
                disabled={room.status !== 'waiting'}
              >
                🚀 Start Game
              </button>
              <p className="room-hint">
                {emptySlotsCount > 0
                  ? `${emptySlotsCount} empty slot(s) will be filled with bots`
                  : 'All players ready — good luck!'
                }
              </p>
            </div>
          ) : (
            <div className="room-waiting-text">
              <div className="spinner-sm"></div>
              <span>Waiting for host to start the game...</span>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
