import { jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-that-is-long-enough-for-jwt';
process.env.NODE_ENV = 'test';
process.env.FRONTEND_URL = 'http://localhost:5173';

const users = new Map();
const resetTokens = [];
const sentEmails = [];

jest.unstable_mockModule('../services/email.service.js', () => ({
  sendPasswordResetEmail: async (toEmail, displayName, resetUrl) => {
    sentEmails.push({ toEmail, displayName, resetUrl });
  }
}));

jest.unstable_mockModule('../services/user.service.js', () => ({
  default: {
    async register(username, displayName, passwordHash, email = null) {
      if (users.has(username.toLowerCase())) throw new Error('USERNAME_TAKEN');
      const user = {
        id: `00000000-0000-4000-8000-${String(users.size + 1).padStart(12, '0')}`,
        username,
        display_name: displayName,
        email,
        password_hash: passwordHash,
        requires_password_reset: false
      };
      users.set(username.toLowerCase(), user);
      return user;
    },
    async findByUsername(username) {
      return users.get(username.toLowerCase()) || null;
    },
    async findById(userId) {
      return Array.from(users.values()).find(user => user.id === userId) || null;
    },
    async findByEmail(email) {
      return Array.from(users.values()).find(user => user.email?.toLowerCase() === email.toLowerCase()) || null;
    },
    async updatePassword(userId, passwordHash) {
      const user = Array.from(users.values()).find(entry => entry.id === userId);
      if (!user) return null;
      user.password_hash = passwordHash;
      user.requires_password_reset = false;
      return user;
    },
    async createPasswordResetToken(userId, tokenHash, expiresAt) {
      const token = {
        id: `token-${resetTokens.length + 1}`,
        user_id: userId,
        token_hash: tokenHash,
        expires_at: expiresAt,
        used_at: null
      };
      resetTokens.push(token);
      return token;
    },
    async resetPasswordWithToken(tokenHash, passwordHash) {
      const token = resetTokens.find(entry => entry.token_hash === tokenHash && !entry.used_at && entry.expires_at > new Date());
      if (!token) return null;
      const user = Array.from(users.values()).find(entry => entry.id === token.user_id);
      if (!user) return null;
      user.password_hash = passwordHash;
      user.requires_password_reset = false;
      token.used_at = new Date();
      return { userId: user.id, tokenId: token.id };
    },
    async updateLastSeen() {},
    async getStats() {
      return { total_games: 0, total_wins: 0, win_rate_pct: 0, moon_shots: 0, avg_score: 0, first_game_at: null };
    }
  }
}));

const { default: authRoutes } = await import('./auth.routes.js');

function app() {
  const server = express();
  server.use(express.json());
  server.use('/api/auth', authRoutes);
  return server;
}

describe('Auth Routes', () => {
  beforeEach(() => {
    users.clear();
    resetTokens.length = 0;
    sentEmails.length = 0;
  });

  test('POST /api/auth/register creates user and returns token', async () => {
    const res = await request(app()).post('/api/auth/register').send({
      username: 'alice',
      displayName: 'Alice',
      email: 'alice@example.com',
      password: 'password123'
    });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(await bcrypt.compare('password123', users.get('alice').password_hash)).toBe(true);
  });

  test('POST /api/auth/register rejects duplicate username and weak password', async () => {
    await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', password: 'password123' });
    expect((await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice 2', password: 'password123' })).status).toBe(400);
    expect((await request(app()).post('/api/auth/register').send({ username: 'bob', displayName: 'Bob', password: 'short' })).status).toBe(400);
  });

  test('POST /api/auth/login returns token for correct credentials', async () => {
    await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', password: 'password123' });
    const res = await request(app()).post('/api/auth/login').send({ username: 'alice', password: 'password123' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
  });

  test('POST /api/auth/login with requires_password_reset user returns flag', async () => {
    await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', password: 'password123' });
    users.get('alice').requires_password_reset = true;
    const res = await request(app()).post('/api/auth/login').send({ username: 'alice', password: 'password123' });
    expect(res.status).toBe(200);
    expect(res.body.user.requiresPasswordReset).toBe(true);
    expect(jwt.decode(res.body.token).requiresPasswordReset).toBe(true);
  });

  test('POST /api/auth/login returns 401 for wrong password or unknown username', async () => {
    await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', password: 'password123' });
    expect((await request(app()).post('/api/auth/login').send({ username: 'alice', password: 'wrongpass' })).status).toBe(401);
    expect((await request(app()).post('/api/auth/login').send({ username: 'missing', password: 'wrongpass' })).status).toBe(401);
  });

  test('GET /api/auth/me returns user for valid token and rejects missing/expired token', async () => {
    const register = await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', password: 'password123' });
    expect((await request(app()).get('/api/auth/me').set('Authorization', `Bearer ${register.body.token}`)).status).toBe(200);
    expect((await request(app()).get('/api/auth/me')).status).toBe(401);
    const expired = jwt.sign({ userId: 'u1', username: 'x', displayName: 'X' }, process.env.JWT_SECRET, { expiresIn: '-1s', algorithm: 'HS256' });
    expect((await request(app()).get('/api/auth/me').set('Authorization', `Bearer ${expired}`)).status).toBe(401);
  });

  test('POST /api/auth/change-password updates password with correct current password', async () => {
    const register = await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', password: 'password123' });
    const res = await request(app())
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${register.body.token}`)
      .send({ currentPassword: 'password123', newPassword: 'newpass123' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(await bcrypt.compare('newpass123', users.get('alice').password_hash)).toBe(true);
  });

  test('POST /api/auth/change-password rejects missing auth token', async () => {
    expect((await request(app()).post('/api/auth/change-password').send({ currentPassword: 'password123', newPassword: 'newpass123' })).status).toBe(401);
  });

  test('POST /api/auth/change-password rejects wrong current password', async () => {
    const register = await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', password: 'password123' });
    expect((await request(app()).post('/api/auth/change-password').set('Authorization', `Bearer ${register.body.token}`).send({ currentPassword: 'wrongpass', newPassword: 'newpass123' })).status).toBe(401);
  });

  test('POST /api/auth/change-password rejects weak new password', async () => {
    const register = await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', password: 'password123' });
    expect((await request(app()).post('/api/auth/change-password').set('Authorization', `Bearer ${register.body.token}`).send({ currentPassword: 'password123', newPassword: 'short' })).status).toBe(400);
  });
});

describe('Forgot Password', () => {
  beforeEach(() => {
    users.clear();
    resetTokens.length = 0;
    sentEmails.length = 0;
  });

  test('POST /api/auth/forgot-password with valid email returns identical message to unknown email', async () => {
    await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', email: 'alice@example.com', password: 'password123' });
    const known = await request(app()).post('/api/auth/forgot-password').send({ email: 'alice@example.com' });
    const unknown = await request(app()).post('/api/auth/forgot-password').send({ email: 'missing@example.com' });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual(unknown.body);
  });

  test('POST /api/auth/forgot-password with unknown email does not reveal user does not exist', async () => {
    const res = await request(app()).post('/api/auth/forgot-password').send({ email: 'missing@example.com' });
    expect(res.status).toBe(200);
    expect(resetTokens).toHaveLength(0);
    expect(sentEmails).toHaveLength(0);
  });

  test('POST /api/auth/forgot-password with invalid email format returns 400', async () => {
    const res = await request(app()).post('/api/auth/forgot-password').send({ email: 'bad-email' });
    expect(res.status).toBe(400);
  });

  test('POST /api/auth/forgot-password inserts token into DB for known email', async () => {
    await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', email: 'alice@example.com', password: 'password123' });
    const res = await request(app()).post('/api/auth/forgot-password').send({ email: 'alice@example.com' });
    expect(res.status).toBe(200);
    expect(resetTokens).toHaveLength(1);
    expect(resetTokens[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(sentEmails[0].resetUrl).toMatch(/token=[0-9a-f]{64}$/);
  });
});

describe('Reset Password', () => {
  beforeEach(() => {
    users.clear();
    resetTokens.length = 0;
    sentEmails.length = 0;
  });

  async function createResetToken() {
    await request(app()).post('/api/auth/register').send({ username: 'alice', displayName: 'Alice', email: 'alice@example.com', password: 'password123' });
    await request(app()).post('/api/auth/forgot-password').send({ email: 'alice@example.com' });
    const rawToken = new URL(sentEmails[0].resetUrl).searchParams.get('token');
    return { rawToken, user: users.get('alice'), token: resetTokens[0] };
  }

  test('POST /api/auth/reset-password with valid token updates password hash', async () => {
    const { rawToken, user } = await createResetToken();
    const res = await request(app()).post('/api/auth/reset-password').send({ token: rawToken, newPassword: 'newpass123' });
    expect(res.status).toBe(200);
    expect(await bcrypt.compare('newpass123', user.password_hash)).toBe(true);
  });

  test('POST /api/auth/reset-password with valid token marks token as used', async () => {
    const { rawToken, token } = await createResetToken();
    await request(app()).post('/api/auth/reset-password').send({ token: rawToken, newPassword: 'newpass123' });
    expect(token.used_at).toBeInstanceOf(Date);
  });

  test('POST /api/auth/reset-password with already-used token returns 400', async () => {
    const { rawToken } = await createResetToken();
    await request(app()).post('/api/auth/reset-password').send({ token: rawToken, newPassword: 'newpass123' });
    const second = await request(app()).post('/api/auth/reset-password').send({ token: rawToken, newPassword: 'another123' });
    expect(second.status).toBe(400);
  });

  test('POST /api/auth/reset-password with expired token returns 400', async () => {
    const { rawToken, token } = await createResetToken();
    token.expires_at = new Date(Date.now() - 1000);
    const res = await request(app()).post('/api/auth/reset-password').send({ token: rawToken, newPassword: 'newpass123' });
    expect(res.status).toBe(400);
  });

  test('POST /api/auth/reset-password with malformed token returns 400 without touching DB', async () => {
    const res = await request(app()).post('/api/auth/reset-password').send({ token: 'bad', newPassword: 'newpass123' });
    expect(res.status).toBe(400);
    expect(resetTokens).toHaveLength(0);
  });

  test('POST /api/auth/reset-password with weak password returns 400', async () => {
    const { rawToken } = await createResetToken();
    const res = await request(app()).post('/api/auth/reset-password').send({ token: rawToken, newPassword: 'short' });
    expect(res.status).toBe(400);
  });
});
