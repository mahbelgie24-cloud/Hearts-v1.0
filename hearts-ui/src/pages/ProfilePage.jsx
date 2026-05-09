import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import api from '../api';
import { useAuth } from '../hooks/useAuth';

export default function ProfilePage() {
  const { username } = useParams();
  const { user: currentUser } = useAuth();
  
  const [profile, setProfile] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchProfileData = async () => {
      setLoading(true);
      setError('');
      try {
        const [statsRes, historyRes] = await Promise.all([
          api.get(`/api/users/${username}/stats`),
          api.get(`/api/users/${username}/history`)
        ]);
        
        setProfile(statsRes.data);
        setHistory(historyRes.data.history);
      } catch (err) {
        setError(err.response?.data?.error || 'Profile not found');
      } finally {
        setLoading(false);
      }
    };

    fetchProfileData();
  }, [username]);

  if (loading) return <div className="loading">Loading profile...</div>;
  if (error) return (
    <div className="results-page">
      <div className="glass-card">
        <h3>Error</h3>
        <p>{error.replace(/_/g, ' ')}</p>
        <Link to="/lobby" className="btn btn-primary">Back to Lobby</Link>
      </div>
    </div>
  );

  const isOwnProfile = currentUser?.username === username;

  return (
    <div className="profile-page">
      <div className="profile-inner">
        <header className="profile-hero glass-card">
          <div className="profile-av">{profile.displayName?.charAt(0)?.toUpperCase() || '?'}</div>
          <div>
            <h1 className="profile-display">{profile.displayName}</h1>
            <div className="profile-handle">@{profile.username}</div>
            {profile.stats.first_game_at && (
              <div className="profile-since">
                Playing since {new Date(profile.stats.first_game_at).toLocaleDateString()}
              </div>
            )}
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
            <Link to="/lobby" className="btn btn-ghost btn-sm">← Lobby</Link>
            {isOwnProfile && <button className="btn btn-secondary btn-sm">Edit Profile</button>}
          </div>
        </header>

        <main>
          <section>
            <div className="stats-row">
              <StatCard label="Total Games" value={profile.stats.total_games} icon="🎮" />
              <StatCard label="Win Rate" value={`${profile.stats.win_rate_pct}%`} icon="🏆" progress={Number(profile.stats.win_rate_pct) || 0} />
              <StatCard label="Avg Score" value={profile.stats.avg_score} icon="📊" />
              <StatCard label="Moon Shots" value={profile.stats.moon_shots} icon="🌙" />
            </div>
          </section>

          <section>
            <h3 className="history-section-title">Recent Games</h3>
            <div>
              {history.length === 0 ? (
                <p className="history-empty">No games recorded yet.</p>
              ) : (
                history.map((game, idx) => (
                  <motion.div 
                    key={game.id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.05 }}
                    className="glass-card glass-panel history-item"
                  >
                    <div className="hi-rank">
                      {game.rank === 1 ? '🥇' : game.rank === 2 ? '🥈' : game.rank === 3 ? '🥉' : '4'}
                    </div>
                    <div className="hi-info">
                      <div className="hi-date">{new Date(game.ended_at).toLocaleDateString()} · {game.rounds} Rounds</div>
                      <div className="hi-score">{game.final_score} pts · {(game.opponents || []).map(o => o.displayName || o.username).join(', ') || 'Solo record'}</div>
                    </div>
                    {game.shot_moon && <span className="hi-moon">🌙 Moon Shot</span>}
                  </motion.div>
                ))
              )}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon, progress }) {
  return (
    <motion.div 
      whileHover={{ y: -5 }}
      className="glass-card glass-panel stat-tile"
    >
      <div className="stat-lbl">{label}</div>
      <div className="stat-val">
        {value} {icon && <span>{icon}</span>}
      </div>
      {progress !== undefined && (
        <div className="progress-ring" style={{ '--progress': `${Math.min(100, Math.max(0, progress))}%` }} />
      )}
    </motion.div>
  );
}
