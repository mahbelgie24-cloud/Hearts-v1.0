const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RANKS = new Set(['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']);
const SUITS = new Set(['C', 'D', 'H', 'S']);
const DIFFICULTIES = new Set(['EASY', 'MEDIUM']);

export function stripHtml(value) {
  return String(value || '').replace(/<[^>]*>/g, '').trim();
}

export function isValidRoomId(roomId) {
  return typeof roomId === 'string' && UUID_RE.test(roomId);
}

export function isValidCard(card) {
  if (typeof card !== 'string') return false;
  const rank = card.slice(0, -1);
  const suit = card.slice(-1);
  return RANKS.has(rank) && SUITS.has(suit);
}

export function normalizeRoomSettings(payload = {}) {
  const name = stripHtml(payload.name || '');
  const botDifficulty = String(payload.botDifficulty || 'MEDIUM').toUpperCase();
  const maxSpectators = Number(payload.maxSpectators ?? 10);

  if (name.length > 30) {
    return { valid: false, error: 'INVALID_ROOM_NAME' };
  }
  if (!DIFFICULTIES.has(botDifficulty)) {
    return { valid: false, error: 'INVALID_BOT_DIFFICULTY' };
  }
  if (!Number.isInteger(maxSpectators) || maxSpectators < 0 || maxSpectators > 10) {
    return { valid: false, error: 'INVALID_MAX_SPECTATORS' };
  }

  return {
    valid: true,
    value: {
      name: name || undefined,
      botDifficulty,
      maxSpectators
    }
  };
}

export function validateSocketPayload(payload, rules) {
  if (rules.roomId && !isValidRoomId(payload?.roomId)) {
    return { valid: false, error: 'INVALID_ROOM_ID' };
  }
  if (rules.card && !isValidCard(payload?.card)) {
    return { valid: false, error: 'INVALID_CARD' };
  }
  if (rules.cards) {
    if (!Array.isArray(payload?.cards) || payload.cards.length !== 3) {
      return { valid: false, error: 'INVALID_CARDS' };
    }
    if (new Set(payload.cards).size !== 3 || !payload.cards.every(isValidCard)) {
      return { valid: false, error: 'INVALID_CARDS' };
    }
  }
  return { valid: true, error: null };
}

export function rejectInvalidSocketPayload(socket, eventName, result) {
  if (result.valid) return false;
  console.warn(`[Validation] ${eventName} rejected for user ${socket.user?.id || 'unknown'}: ${result.error}`);
  socket.emit('ERROR', {
    type: 'VALIDATION_ERROR',
    code: 'VALIDATION_ERROR',
    message: 'Invalid request data'
  });
  return true;
}

const RATE_LIMITS = {
  PLAY_CARD: { max: 15, windowMs: 10_000 },
  PASS_CARDS: { max: 3, windowMs: 30_000 },
  CREATE_ROOM: { max: 5, windowMs: 60_000 },
  JOIN_ROOM: { max: 10, windowMs: 60_000 }
};

export function isRateLimited(socket, eventName) {
  const limit = RATE_LIMITS[eventName];
  if (!limit) return false;

  const now = Date.now();
  const store = socket.data.rateLimits || {};
  const current = store[eventName] || { count: 0, resetAt: now + limit.windowMs };
  if (now > current.resetAt) {
    current.count = 0;
    current.resetAt = now + limit.windowMs;
  }
  current.count += 1;
  store[eventName] = current;
  socket.data.rateLimits = store;

  if (current.count <= limit.max) return false;

  console.warn(`[RateLimit] ${eventName} exceeded by socket ${socket.id}, user ${socket.user?.id || 'unknown'}`);
  socket.emit('ERROR', { type: 'RATE_LIMITED', code: 'RATE_LIMITED', message: 'Too many requests' });
  return true;
}
