import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET;

/**
 * Socket.io middleware.
 * Reads token from socket.handshake.auth.token
 * Sets socket.user = { id, username, displayName }
 *
 * On missing/invalid token → next(new Error('UNAUTHORIZED'))
 * This closes the socket connection before it's established.
 */
export function socketAuth(socket, next) {
  const token = socket.handshake.auth?.token;

  if (!token) {
    return next(new Error('UNAUTHORIZED: token required'));
  }

  // Handle Anonymous/Guest Tokens
  if (token.startsWith('anon_')) {
    const anonId = token.split('_')[1];
    socket.user = {
      id: anonId,
      username: `guest_${anonId.slice(0, 5)}`,
      displayName: `Guest ${anonId.slice(0, 5)}`
    };
    return next();
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    socket.user = {
      id:          decoded.userId,
      username:    decoded.username,
      displayName: decoded.displayName,
      requiresPasswordReset: Boolean(decoded.requiresPasswordReset)
    };
    next();
  } catch (err) {
    next(new Error('UNAUTHORIZED: invalid token'));
  }
}

/**
 * Express middleware for REST routes.
 * Reads Authorization: Bearer <token>
 * Sets req.user = { id, username, displayName }
 *
 * On failure → 401 JSON response
 */
export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'TOKEN_REQUIRED' });
  }

  const token = authHeader.slice(7);

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = {
      id:          decoded.userId,
      username:    decoded.username,
      displayName: decoded.displayName,
      requiresPasswordReset: Boolean(decoded.requiresPasswordReset)
    };
    next();
  } catch (err) {
    res.status(401).json({ error: 'INVALID_TOKEN' });
  }
}
