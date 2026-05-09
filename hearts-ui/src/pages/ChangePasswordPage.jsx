import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import api from '../api';
import { useAuth } from '../hooks/useAuth';

export default function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const { user, updateSession } = useAuth();
  const navigate = useNavigate();

  const strength = useMemo(() => {
    if (newPassword.length < 8) return { label: 'Too short', className: 'danger' };
    const hasLetters = /[a-z]/i.test(newPassword);
    const hasNumbers = /\d/.test(newPassword);
    return hasLetters && hasNumbers
      ? { label: 'Strong', className: 'success' }
      : { label: 'Weak', className: 'warning' };
  }, [newPassword]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!currentPassword || !newPassword) return setError('Please complete all password fields.');
    if (newPassword.length < 8) return setError('Password must be at least 8 characters.');
    if (newPassword === currentPassword) return setError('New password must be different from the current password.');
    if (newPassword !== confirmPassword) return setError('Passwords do not match.');

    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const { data } = await api.post('/api/auth/change-password', { currentPassword, newPassword });
      updateSession(data.token, data.user);
      setSuccess('Password updated successfully');
      setTimeout(() => navigate('/lobby', { replace: true }), 1200);
    } catch (err) {
      setError(err.response?.data?.error || 'Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <motion.form
        className="glass-card glass-panel auth-card"
        initial={{ opacity: 0, scale: 0.96, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onSubmit={handleSubmit}
      >
        <div className="auth-logo">
          <span className="auth-logo-icon">♥</span>
          <h1>Set Your Password</h1>
          <p>For your security, please set a new password before continuing.</p>
        </div>

        <div className="input-group">
          <label className="input-label">Current Password</label>
          <input
            className="input-field form-input"
            type={showPasswords ? 'text' : 'password'}
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            disabled={loading}
            autoComplete="current-password"
          />
        </div>

        <div className="input-group">
          <label className="input-label">New Password</label>
          <input
            className="input-field form-input"
            type={showPasswords ? 'text' : 'password'}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            disabled={loading}
            autoComplete="new-password"
          />
          <div className={`password-strength ${strength.className}`}>{strength.label}</div>
        </div>

        <div className="input-group">
          <label className="input-label">Confirm New Password</label>
          <input
            className="input-field form-input"
            type={showPasswords ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            disabled={loading}
            autoComplete="new-password"
          />
        </div>

        <label className="radio-option" style={{ justifyContent: 'flex-start' }}>
          <input type="checkbox" checked={showPasswords} onChange={(event) => setShowPasswords(event.target.checked)} />
          Show passwords
        </label>

        {error && <div className="auth-error">{error}</div>}
        {success && <div className="auth-success">{success}</div>}

        <button className="btn btn-primary btn-lg btn-full" type="submit" disabled={loading}>
          {loading ? 'Updating...' : 'Update Password'}
        </button>

        {!user?.requiresPasswordReset && (
          <Link className="btn btn-ghost btn-full" to="/lobby">Cancel</Link>
        )}
      </motion.form>
    </div>
  );
}
