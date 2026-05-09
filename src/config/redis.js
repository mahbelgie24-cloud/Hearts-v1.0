/**
 * src/config/redis.js
 */
import { createClient } from 'redis';

let client;
let mode = 'in-memory-fallback';
/** In-memory KV with optional TTL — mirrors SET NX / PX / EX enough for locks and bot guards */
const memoryStore = new Map(); // key -> { value, expireAt: number | null }
const setStore = new Map();

function mockPeek(key) {
  const entry = memoryStore.get(key);
  if (!entry) return undefined;
  if (entry.expireAt != null && Date.now() >= entry.expireAt) {
    memoryStore.delete(key);
    return undefined;
  }
  return entry;
}

const mockClient = {
  get: async (key) => {
    const entry = mockPeek(key);
    return entry !== undefined ? entry.value : null;
  },
  set: async (key, val, opts = {}) => {
    const existing = mockPeek(key);
    if (opts.NX && existing !== undefined) return null;
    let expireAt = null;
    if (opts.PX != null) expireAt = Date.now() + Number(opts.PX);
    else if (opts.EX != null) expireAt = Date.now() + Number(opts.EX) * 1000;
    memoryStore.set(key, { value: val, expireAt });
    return 'OK';
  },
  del: async (key) => (memoryStore.delete(key) ? 1 : 0),
  setEx: async (key, seconds, val) => {
    memoryStore.set(key, { value: val, expireAt: Date.now() + seconds * 1000 });
    return 'OK';
  },
  sAdd: async (key, member) => {
    if (!setStore.has(key)) setStore.set(key, new Set());
    setStore.get(key).add(member);
    return 1;
  },
  sMembers: async (key) => {
    if (!setStore.has(key)) return [];
    return Array.from(setStore.get(key));
  },
  sRem: async (key, member) => {
    if (!setStore.has(key)) return 0;
    return setStore.get(key).delete(member) ? 1 : 0;
  },
  keys: async (pattern) => {
    const prefix = pattern.replace(/\*$/, '');
    return Array.from(memoryStore.keys()).filter(k => mockPeek(k) !== undefined && k.startsWith(prefix));
  },
  on: () => {},
  connect: async () => { console.log('✅ Mock Redis Connected'); }
};

export async function initRedis() {
  if (process.env.DB_TYPE === 'mock') {
    console.log('✅ Running in MOCK REDIS mode (Memory Only)');
    client = mockClient;
    mode = 'in-memory-fallback';
    return client;
  }

  const realClient = createClient({ 
    url: process.env.REDIS_URL || 'redis://localhost:6379'
  });

  realClient.on('error', (err) => console.error('Redis Error:', err)); 

  try {
    await realClient.connect();
    client = realClient;
    mode = 'connected';
    console.log('✅ Connected to REAL Redis');
  } catch (err) {
    if (process.env.NODE_ENV === 'production') {
      console.error('Redis connection required in production. Set REDIS_URL or run Redis locally. Exiting.');
      console.error('Redis connection failed in production. Exiting.');
      process.exit(1);
    }

    console.warn('[WARNING] Redis unavailable — using in-memory fallback. DO NOT use this in production. Game state will be lost on restart.');
    client = mockClient;
    mode = 'in-memory-fallback';
  }
  return client;
}

export function getRedisClient() {
  return client || mockClient;
}

export function getRedisMode() {
  return mode;
}
