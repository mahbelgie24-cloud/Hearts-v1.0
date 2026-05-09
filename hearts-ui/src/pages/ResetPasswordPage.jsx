import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import api from '../api';

export default function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const token = new URLSearchParams(location.search).get('token') || '';
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!/^[0-9a-f]{64}$/.test(token)) {
      navigate('/', { replace: true });
    }
  }, [navigate, token]);

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => navigate('/', { replace: true }), 3000);
    return () => clearTimeout(timer);
  }, [navigate, success]);

  const strength = useMemo(() => {
    if (newPassword.length < 8) return { label: 'Too short', className: 'danger' };
    const mixed = /[a-z]/i.test(newPassword) && /\d/.test(newPassword);
    return mixed ? { label: 'Strong', className: 'success' } : { label: 'Weak', className: 'warning' };
  }, [newPassword]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (newPassword.length < 8) return setError('Password must be at least 8 characters');
    if (newPassword !== confirmPassword) return setError('Passwords do not match');

    setLoading(true);
    try {
      await api.post('/api/auth/reset-password', { token, newPassword });
      setSuccess(true);
    } catch (err) {
      setError(err.response?.data?.error || 'This reset link is invalid or has expired.');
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
              <h1>Password Reset!</h1>
              <p>Your password has been updated. You can now log in.</p>
            </div>
            <Link className="btn btn-primary btn-full" to="/">Go to Login</Link>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="auth-logo">
              <span className="auth-logo-icon">♥</span>
              <h1>Set New Password</h1>
            </div>
            <div className="input-group">
              <label className="input-label">New Password</label>
              <input className="input-field form-input" type="password" value={newPassword} onChange={event => setNewPassword(event.target.value)} disabled={loading} autoFocus />
              <div className={`password-strength ${strength.className}`}>{strength.label}</div>
            </div>
            <div className="input-group">
              <label className="input-label">Confirm Password</label>
              <input className="input-field form-input" type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} disabled={loading} />
            </div>
            {error && (
              <div className="auth-error">
                {error}
                <div><Link className="auth-link" to="/forgot-password">Request a new reset link</Link></div>
              </div>
            )}
            <button className="btn btn-primary btn-lg btn-full" type="submit" disabled={loading}>
              {loading ? 'Resetting...' : 'Reset Password'}
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
