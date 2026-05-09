import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../hooks/useAuth';
import { useSocket } from '../hooks/useSocket';

export default function LobbyPage() {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [botDifficulty, setBotDifficulty] = useState('MEDIUM');
  const [maxSpectators, setMaxSpectators] = useState(10);
  
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const socket = useSocket();

  useEffect(() => {
    if (!socket) return;

    console.log('[Lobby] Socket status:', socket.connected ? 'connected' : 'connecting');
    
    // Timeout to stop infinite loading if server is unreachable
    const timeout = setTimeout(() => {
      if (loading) {
        console.warn('[Lobby] Connection timeout');
        setLoading(false);
      }
    }, 6000);

    const handleLobbyRooms = ({ rooms }) => {
      console.log('[Lobby] Received rooms:', rooms.length);
      setRooms(rooms);
      setLoading(false);
      setError(null);
      clearTimeout(timeout);
    };

    const handleLobbyUpdate = ({ action, room }) => {
      setRooms(prev => {
        if (action === 'ADD') return [room, ...prev];
        if (action === 'UPDATE') return prev.map(r => r.roomId === room.roomId ? room : r);
        if (action === 'REMOVE') return prev.filter(r => r.roomId !== room.roomId);
        return prev;
      });
    };

    const handleError = ({ message }) => {
      console.error('[Lobby Socket Error]:', message);
      setError(message);
      setLoading(false);
    };

    // Join lobby if already connected, or wait for connect
    if (socket.connected) {
      socket.emit('JOIN_LOBBY');
    } else {
      socket.once('connect', () => {
        socket.emit('JOIN_LOBBY');
      });
    }
    
    socket.on('LOBBY_ROOMS', handleLobbyRooms);
    socket.on('LOBBY_UPDATE', handleLobbyUpdate);
    socket.on('ERROR', handleError);

    return () => {
      clearTimeout(timeout);
      socket.emit('LEAVE_LOBBY');
      socket.off('LOBBY_ROOMS', handleLobbyRooms);
      socket.off('LOBBY_UPDATE', handleLobbyUpdate);
      socket.off('ERROR', handleError);
    };
  }, [socket]);

  const handleCreateRoom = (e) => {
    e.preventDefault();
    if (!socket?.connected) return alert('Connecting to server...');
    
    socket.emit('CREATE_ROOM', { name: roomName || `${user?.displayName || user?.username}'s Room`, botDifficulty, maxSpectators });
    
    socket.once('ROOM_CREATED', ({ roomId }) => {
      navigate(`/room/${roomId}`, { state: { alreadyJoined: true } });
    });

    socket.once('ERROR', ({ message }) => {
      alert(`Create failed: ${message}`);
    });
  };

  const handleJoin = (roomId) => {
    if (!socket?.connected) return;
    socket.emit('JOIN_ROOM', { roomId });
    socket.once('ROOM_JOINED', () => navigate(`/room/${roomId}`, { state: { alreadyJoined: true } }));
  };

  const handleSpectate = (roomId) => {
    if (!socket?.connected) return;
    socket.emit('SPECTATE_ROOM', { roomId });
    socket.once('SPECTATE_JOINED', () => navigate(`/game/${roomId}`));
  };

  const handleQuickPlay = () => {
    const openRoom = rooms.find(room => room.status === 'waiting' && room.slots.some(slot => slot.type === 'empty'));
    if (openRoom) return handleJoin(openRoom.roomId);
    if (!socket?.connected) return;
    socket.emit('CREATE_ROOM', {
      name: `${user?.displayName || user?.username}'s Room`,
      botDifficulty,
      maxSpectators
    });
    socket.once('ROOM_CREATED', ({ roomId }) => navigate(`/room/${roomId}`, { state: { alreadyJoined: true } }));
  };

  if (loading) {
    return (
      <div className="loading">
        Connecting to Game Lobby...
      </div>
    );
  }

  return (
    <div className="lobby-page">
      <header className="lobby-header">
        <h1 className="lobby-logo">♥ HEARTS</h1>
        <div className="lobby-user">
          <div className="lobby-user-name">
            <Link to={`/profile/${user?.username}`}>
              <span>{user?.displayName}</span>
            </Link>
          </div>
          <button onClick={logout} className="btn btn-ghost btn-sm">Logout</button>
        </div>
      </header>

      <main className="lobby-body lobby-layout">
        {error && (
          <div className="auth-error" style={{ marginBottom: '20px' }}>
            Connection issue: {error}. Trying to reconnect...
          </div>
        )}

        <section className="lobby-main-column">
          <div className="lobby-toolbar">
            <h2 className="lobby-title">Active Rooms <span className="lobby-count">({rooms.length})</span></h2>
            <button className="btn btn-ghost btn-sm" onClick={() => socket?.emit('JOIN_LOBBY')}>Refresh</button>
          </div>

          <div className="rooms-grid">
            <AnimatePresence mode="popLayout">
              {rooms.length === 0 ? (
                <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="empty-lobby glass-card">
                  <div className="empty-lobby-icon">🃏</div>
                  <p>No rooms available. Create one to start playing!</p>
                </motion.div>
              ) : (
                rooms.map(room => {
                  const filled = room.slots.filter(s => s.type !== 'empty').length;
                  const canJoin = room.status === 'waiting' && room.slots.some(s => s.type === 'empty');
                  return (
                    <motion.div key={room.roomId} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="glass-card glass-panel room-card">
                      <div className="room-card-row">
                        <div className="room-card-name">{room.name || `Room #${room.roomId.slice(0, 4)}`}</div>
                        <span className={`status-badge ${room.status}`}>
                          <span className="status-badge-dot"></span>
                          {room.status === 'waiting' ? 'Waiting' : 'In Game'}
                        </span>
                      </div>
                      <div className="room-card-meta">
                        <div className="room-card-slots">
                          {room.slots.map((s, i) => (
                            <div key={i} className={`slot-pip ${s.type}`} title={s.playerName || 'Empty'}>
                              {s.type === 'empty' ? '' : (s.type === 'bot' ? 'B' : (s.playerName || '?').charAt(0).toUpperCase())}
                            </div>
                          ))}
                        </div>
                        <span>{filled}/4 Players</span>
                        <span className="difficulty-pill">{room.settings?.botDifficulty || 'MEDIUM'} bots</span>
                        {room.spectators?.length > 0 && <span>👁 {room.spectators.length}</span>}
                      </div>
                      <div className="room-card-actions">
                        {canJoin ? (
                          <button className="btn btn-primary" onClick={() => handleJoin(room.roomId)}>Join</button>
                        ) : (
                          <button className="btn btn-ghost" onClick={() => handleSpectate(room.roomId)}>Spectate</button>
                        )}
                      </div>
                    </motion.div>
                  );
                })
              )}
            </AnimatePresence>
          </div>
        </section>

        <aside className="lobby-side-column">
          <div className="glass-card-gold lobby-action-card">
            <h3>Quick Play</h3>
            <p>Join the first available room or create a new one instantly.</p>
            <button className="btn btn-primary btn-full" onClick={handleQuickPlay}>Play Now</button>
          </div>
          <div className="glass-card lobby-action-card">
            <h3>Create Room</h3>
            <form onSubmit={handleCreateRoom} className="auth-form">
              <div className="input-group">
                <label className="input-label">Room Name</label>
                <input className="input-field form-input" value={roomName} onChange={e => setRoomName(e.target.value)} placeholder={`${user?.displayName || user?.username}'s Room`} />
              </div>
              <div className="radio-group">
                {['EASY', 'MEDIUM'].map(d => (
                  <label key={d} className={`radio-option ${botDifficulty === d ? 'selected' : ''}`}>
                    <input type="radio" name="difficulty" value={d} checked={botDifficulty === d} onChange={() => setBotDifficulty(d)} />
                    {d === 'EASY' ? 'Easy' : 'Medium'}
                  </label>
                ))}
              </div>
              <div className="stepper-row">
                <span>Max Spectators</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMaxSpectators(Math.max(0, maxSpectators - 1))}>-</button>
                <strong>{maxSpectators}</strong>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMaxSpectators(Math.min(10, maxSpectators + 1))}>+</button>
              </div>
              <button type="submit" className="btn btn-primary btn-full">Create Room</button>
            </form>
          </div>
        </aside>
      </main>

      <AnimatePresence>
        {showCreateModal && (
          <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="glass-card-gold modal-box"
              onClick={e => e.stopPropagation()}
            >
              <form onSubmit={handleCreateRoom}>
                <h3 className="modal-title">Create New Room</h3>
                
                <div className="input-group">
                  <label className="input-label">Room Name</label>
                  <input 
                    className="input-field form-input"
                    type="text" 
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="e.g. Friday Night Hearts"
                    autoFocus
                  />
                </div>

                <div className="input-group" style={{ marginTop: '20px' }}>
                  <label className="input-label">Bot Difficulty</label>
                  <div className="radio-group">
                    {['EASY', 'MEDIUM'].map(d => (
                      <label key={d} className={`radio-option ${botDifficulty === d ? 'selected' : ''}`}>
                        <input 
                          type="radio" 
                          name="difficulty"
                          value={d} 
                          checked={botDifficulty === d} 
                          onChange={() => setBotDifficulty(d)} 
                        /> 
                        {d.charAt(0) + d.slice(1).toLowerCase()}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="modal-footer">
                  <button 
                    type="button" 
                    className="btn btn-ghost"
                    onClick={() => setShowCreateModal(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Create Room ▶
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
