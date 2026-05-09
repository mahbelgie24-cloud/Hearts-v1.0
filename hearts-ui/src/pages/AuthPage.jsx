import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../api';
import { useAuth } from '../hooks/useAuth';

export default function AuthPage() {
  const [tab, setTab]               = useState('login');
  const [username, setUsername]     = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError]           = useState('');
  const [loading, setLoading]       = useState(false);
  const { login } = useAuth();
  const navigate  = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!username.trim()) return setError('Please enter your username.');
    if (!password) return setError('Please enter your password.');
    setError(''); setLoading(true);
    try {
      const { data } = await api.post('/api/auth/login',
        { username: username.trim(), password, rememberMe });
      login(data.token, data.user);
      navigate(data.user?.requiresPasswordReset ? '/change-password' : '/lobby');
    } catch (err) {
      const code = err.response?.data?.error;
      setError(code === 'INVALID_CREDENTIALS'
        ? 'Incorrect username or password.'
        : 'Connection error. Is the server running?');
    } finally { setLoading(false); }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!displayName.trim()) return setError('Please enter a display name.');
    if (!username.trim())    return setError('Please choose a username.');
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username.trim()))
      return setError('Username: 3-20 chars, letters/numbers/underscore only.');
    if (displayName.trim().length < 2)
      return setError('Display name must be at least 2 characters.');
    if (password.length < 8)
      return setError('Password must be at least 8 characters.');
    if (password !== confirmPassword)
      return setError('Passwords do not match.');
    setError(''); setLoading(true);
    try {
      const { data } = await api.post('/api/auth/register', {
        username: username.trim(),
        displayName: displayName.trim(),
        email: email.trim() || null,
        password,
        rememberMe
      });
      login(data.token, data.user);
      navigate(data.user?.requiresPasswordReset ? '/change-password' : '/lobby');
    } catch (err) {
      const code = err.response?.data?.error;
      setError(code === 'USERNAME_TAKEN'
        ? 'That username is taken. Try another.'
        : code === 'WEAK_PASSWORD'
        ? 'Password must be at least 8 characters.'
        : code === 'INVALID_FORMAT'
        ? 'Invalid username format.'
        : 'Connection error. Is the server running?');
    } finally { setLoading(false); }
  };

  return (
    <div className="auth-page">
      <span className="bg-suit bg-suit-spades">♠</span>
      <span className="bg-suit bg-suit-hearts">♥</span>
      <span className="bg-suit bg-suit-diamonds">♦</span>
      <span className="bg-suit bg-suit-clubs">♣</span>
      <motion.div
        className="glass-card glass-panel auth-card"
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.35 }}
      >
        <div className="auth-logo">
          <span className="auth-logo-icon">♥</span>
          <h1>HEARTS</h1>
          <p>The classic card game — online</p>
        </div>

        <div className="auth-tabs">
          {[['login','Sign In'],['register','Create Account']].map(([k,l]) => (
            <div key={k} className={`auth-tab${tab===k?' active':''}`}
              onClick={() => { setTab(k); setError(''); }}>
              {l}
            </div>
          ))}
        </div>

        <AnimatePresence mode="wait">
          {tab === 'login' ? (
            <motion.form key="login" className="auth-form"
              initial={{opacity:0,x:-12}} animate={{opacity:1,x:0}}
              exit={{opacity:0,x:12}} transition={{duration:.18}}
              onSubmit={handleLogin}>
              <div className="input-group">
                <label className="input-label">Username</label>
                <input className="input-field form-input" type="text"
                  placeholder="your_username" value={username}
                  onChange={e=>setUsername(e.target.value)}
                  autoFocus autoComplete="username" disabled={loading}/>
              </div>
              <div className="input-group">
                <label className="input-label">Password</label>
                <input className="input-field form-input" type="password"
                  placeholder="••••••••" value={password}
                  onChange={e=>setPassword(e.target.value)}
                  autoComplete="current-password" disabled={loading}/>
              </div>
              <label className="radio-option" style={{ justifyContent: 'flex-start' }}>
                <input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)} />
                Remember me
              </label>
              <div className="pass-hint">
                New accounts require a password. Existing development accounts use temporary password changeme123.
              </div>
              {error && <div className="auth-error">{error}</div>}
              <button type="submit"
                className="btn btn-primary btn-lg btn-full"
                disabled={loading}>
                {loading ? 'Entering…' : 'Enter Game ♥'}
              </button>
              <Link className="auth-link" to="/forgot-password">Forgot your password?</Link>
            </motion.form>
          ) : (
            <motion.form key="register" className="auth-form"
              initial={{opacity:0,x:12}} animate={{opacity:1,x:0}}
              exit={{opacity:0,x:-12}} transition={{duration:.18}}
              onSubmit={handleRegister}>
              <div className="input-group">
                <label className="input-label">Display Name</label>
                <input className="input-field form-input" type="text"
                  placeholder="Ahmed Al-Rashid" value={displayName}
                  onChange={e=>setDisplayName(e.target.value)}
                  autoFocus autoComplete="name" disabled={loading}/>
              </div>
              <div className="input-group">
                <label className="input-label">Username</label>
                <input className="input-field form-input" type="text"
                  placeholder="ahmed_plays" value={username}
                  onChange={e=>setUsername(e.target.value)}
                  autoComplete="username" disabled={loading}/>
              </div>
              <div className="input-group">
                <label className="input-label">Email</label>
                <input className="input-field form-input" type="email"
                  placeholder="you@example.com" value={email}
                  onChange={e=>setEmail(e.target.value)}
                  autoComplete="email" disabled={loading}/>
              </div>
              <div className="input-group">
                <label className="input-label">Password</label>
                <input className="input-field form-input" type="password"
                  placeholder="••••••••" value={password}
                  onChange={e=>setPassword(e.target.value)}
                  autoComplete="new-password" disabled={loading}/>
              </div>
              <div className="input-group">
                <label className="input-label">Confirm Password</label>
                <input className="input-field form-input" type="password"
                  placeholder="••••••••" value={confirmPassword}
                  onChange={e=>setConfirmPassword(e.target.value)}
                  autoComplete="new-password" disabled={loading}/>
              </div>
              {error && <div className="auth-error">{error}</div>}
              <button type="submit"
                className="btn btn-primary btn-lg btn-full"
                disabled={loading}>
                {loading ? 'Creating…' : 'Join Hearts ♠'}
              </button>
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
