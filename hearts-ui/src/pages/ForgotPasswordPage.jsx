import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import api from '../api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Invalid email format');
      return;
    }

    setLoading(true);
    try {
      await api.post('/api/auth/forgot-password', { email: email.trim() });
      setSuccess(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <motion.div className="glass-card glass-panel auth-card" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
        {success ? (
          <div className="auth-form">
            <div className="success-icon">✓</div>
            <div className="auth-logo">
              <h1>Check Your Email</h1>
              <p>If an account with that address exists, a reset link is on its way. Check your inbox and spam folder. The link expires in 1 hour.</p>
            </div>
            <Link className="btn btn-primary btn-full" to="/">Back to Login</Link>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="auth-logo">
              <span className="auth-logo-icon">♥</span>
              <h1>Forgot Password</h1>
              <p>Enter your email address and we'll send you a reset link.</p>
            </div>
            <div className="input-group">
              <label className="input-label">Email</label>
              <input className="input-field form-input" type="email" value={email} onChange={event => setEmail(event.target.value)} disabled={loading} autoFocus />
            </div>
            {error && <div className="auth-error">{error}</div>}
            <button className="btn btn-primary btn-lg btn-full" type="submit" disabled={loading}>
              {loading ? 'Sending...' : 'Send Reset Link'}
            </button>
            <Link className="auth-link" to="/">Back to Login</Link>
          </form>
        )}
      </motion.div>
    </div>
  );
}
