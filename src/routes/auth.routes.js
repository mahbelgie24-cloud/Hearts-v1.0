import express from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import UserService from '../services/user.service.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { sendPasswordResetEmail } from '../services/email.service.js';

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRY = '24h';
const REMEMBER_ME_EXPIRY = '30d';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // 20 attempts per window
  message: { error: 'TOO_MANY_REQUESTS' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test'
});

const changePasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: 'TOO_MANY_PASSWORD_CHANGE_ATTEMPTS' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test'
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3,
  message: { error: 'TOO_MANY_PASSWORD_RESET_REQUESTS' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test'
});

const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: 'TOO_MANY_PASSWORD_RESET_ATTEMPTS' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test'
});

function signToken(user, rememberMe = false) {
  return jwt.sign(
    {
      userId:      user.id,
      username:    user.username,
      displayName: user.display_name,
      requiresPasswordReset: Boolean(user.requires_password_reset)
    },
    JWT_SECRET,
    { expiresIn: rememberMe ? REMEMBER_ME_EXPIRY : JWT_EXPIRY, algorithm: 'HS256' }
  );
}

// POST /api/auth/register
router.post('/register', authLimiter, async (req, res) => {
  const { username, displayName, password, email = null, rememberMe = false } = req.body;
  if (!username || !displayName || !password) {
    return res.status(400).json({ error: 'MISSING_FIELDS' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'WEAK_PASSWORD' });
  }
  const normalizedEmail = email ? String(email).trim().toLowerCase() : null;
  if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: 'INVALID_EMAIL' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await UserService.register(username, displayName, passwordHash, normalizedEmail);
    const token = signToken(user, Boolean(rememberMe));
    res.status(201).json({
      token,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        requiresPasswordReset: Boolean(user.requires_password_reset)
      }
    });
  } catch (err) {
    if (err.message === 'USERNAME_TAKEN') {
      return res.status(400).json({ error: 'USERNAME_TAKEN' });
    }
    if (err.message === 'INVALID_FORMAT') {
      return res.status(400).json({ error: 'INVALID_FORMAT' });
    }
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req, res) => {
  const { username, password, rememberMe = false } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'MISSING_FIELDS' });
  }

  try {
    const user = await UserService.findByUsername(username);
    if (!user) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash || '');
    if (!passwordMatches) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    await UserService.updateLastSeen(user.id);
    const token = signToken(user, Boolean(rememberMe));
    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        requiresPasswordReset: Boolean(user.requires_password_reset)
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  try {
    const stats = await UserService.getStats(req.user.id);
    res.json({ user: req.user, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/change-password
router.post('/change-password', changePasswordLimiter, requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'MISSING_FIELDS' });
  }
  if (String(newPassword).length < 8) {
    return res.status(400).json({ error: 'WEAK_PASSWORD' });
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({ error: 'PASSWORD_UNCHANGED' });
  }

  try {
    const user = await UserService.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'USER_NOT_FOUND' });
    }

    const currentMatches = await bcrypt.compare(currentPassword, user.password_hash || '');
    if (!currentMatches) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updatedUser = await UserService.updatePassword(user.id, passwordHash);
    const token = signToken(updatedUser, false);
    res.json({
      success: true,
      message: 'Password updated successfully',
      token,
      user: {
        id: updatedUser.id,
        username: updatedUser.username,
        displayName: updatedUser.display_name,
        requiresPasswordReset: false
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', forgotPasswordLimiter, async (req, res) => {
  const { email } = req.body;
  const safeResponse = {
    message: 'If an account with that email exists, a reset link has been sent.'
  };

  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: 'Invalid email format' });
  }

  try {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await UserService.findByEmail(normalizedEmail);
    if (!user?.email) {
      return res.json(safeResponse);
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await UserService.createPasswordResetToken(user.id, tokenHash, expiresAt);

    const baseUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const resetUrl = `${baseUrl}/reset-password?token=${rawToken}`;
    await sendPasswordResetEmail(user.email, user.display_name, resetUrl);

    res.json(safeResponse);
  } catch (err) {
    console.error('[Auth] forgot-password failed:', err.message);
    res.status(500).json({ error: 'RESET_REQUEST_FAILED' });
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', resetPasswordLimiter, async (req, res) => {
  const { token, newPassword } = req.body;
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) {
    return res.status(400).json({ error: 'Reset link is invalid or has expired.' });
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    return res.status(400).json({ error: 'WEAK_PASSWORD' });
  }

  try {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const passwordHash = await bcrypt.hash(newPassword, 12);
    const result = await UserService.resetPasswordWithToken(tokenHash, passwordHash);
    if (!result) {
      return res.status(400).json({ error: 'Reset link is invalid or has expired.' });
    }

    res.json({ message: 'Password reset successfully. You can now log in.' });
  } catch (err) {
    console.error('[Auth] reset-password failed:', err.message);
    res.status(500).json({ error: 'RESET_PASSWORD_FAILED' });
  }
});

export default router;
