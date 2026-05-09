/**
 * src/server.js
 */
import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

import { initRedis, getRedisMode } from './config/redis.js';
import RoomService from './services/room.service.js';
import { sanitizeRoomForClient } from './utils/state.sanitizer.js';
import registerGameHandlers, { broadcastGameState } from './sockets/game.handler.js';
import { startGameSweeper } from './utils/game.sweeper.js';
import { cleanupTransientRuntimeKeys } from './utils/runtime.cleanup.js';
import { clearAllRoundAutoAdvanceTimers } from './utils/round.advance.js';
import { testConnection, getPool } from './db/pool.js';
import { runMigrations } from './db/migrate.js';
import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import { socketAuth } from './middleware/auth.middleware.js';
import { getRedisClient } from './config/redis.js';

const app = express();
let stopSweeper = null;
const execAsync = promisify(exec);

// Production CORS Configuration
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : ['http://localhost:5173', 'http://localhost:3000'];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow any origin in development for easier local network testing
    if (!origin || process.env.NODE_ENV === 'development') {
      return callback(null, true);
    }
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true
};

app.use(cors(corsOptions));
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);

app.get('/api/health', async (req, res) => {
  const services = {
    database: 'ok',
    redis: getRedisMode() === 'connected' ? 'ok' : 'degraded',
    redisMode: getRedisMode()
  };
  let activeRooms = 0;

  try {
    await getPool().query('SELECT 1');
  } catch (err) {
    services.database = 'error';
    console.error('[Health] Database check failed:', err.message);
  }

  try {
    activeRooms = (await RoomService.listRooms()).length;
  } catch (err) {
    services.redis = 'error';
    console.error('[Health] Redis/room check failed:', err.message);
  }

  const status = services.database === 'ok' && services.redis !== 'error' ? 'ok' : 'error';
  res.status(status === 'ok' ? 200 : 503).json({
    status,
    uptime: Math.round(process.uptime()),
    version: '1.0.0',
    services,
    activeRooms,
    connectedSockets: io?.engine?.clientsCount || 0,
    environment: process.env.NODE_ENV || 'development'
  });
});

app.get('/api/rooms', async (req, res) => {
  try {
    const rooms = await RoomService.listRooms('waiting');
    res.json({ rooms: rooms.map(sanitizeRoomForClient) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const httpServer = createServer(app);
const io = new Server(httpServer, { 
  cors: { 
    origin: process.env.NODE_ENV === 'development' ? true : allowedOrigins,
    credentials: true
  } 
});

io.use(socketAuth);

io.on('connection', (socket) => {
  socket.on('JOIN_LOBBY', async () => {
    try {
      socket.join('lobby');
      const rooms = await RoomService.listRooms('waiting');
      socket.emit('LOBBY_ROOMS', { rooms: rooms.map(sanitizeRoomForClient) });
    } catch (err) {
      console.error('[Socket Error] JOIN_LOBBY:', err.message);
      socket.emit('ERROR', { code: 'LOBBY_FAILED', message: err.message });
    }
  });

  socket.on('LEAVE_LOBBY', () => {
    socket.leave('lobby');
  });

  registerGameHandlers(io, socket);
});

function validateEnvironment() {
  const required = ['DATABASE_URL', 'JWT_SECRET'];
  const missing = required.filter(key => !process.env[key]);
  
  if (missing.length > 0) {
    console.error('❌ Missing required environment variables:');
    missing.forEach(key => console.error(`   - ${key}`));
    process.exit(1);
  }
  
  // Check JWT_SECRET length in ALL environments
  if (process.env.JWT_SECRET.length < 32) {
    console.error('❌ JWT_SECRET must be at least 32 characters');
    console.error('   Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
    process.exit(1);
  }
  
  console.log('✅ Environment variables validated');
}

async function start() {
  const PORT = process.env.PORT || 3005;
  const HOST = '0.0.0.0';
  validateEnvironment();
  await testConnection();
  await runMigrations();
  await initRedis();
  const cleanedKeys = await cleanupTransientRuntimeKeys();
  if (cleanedKeys > 0) {
    console.log(`🧼 Cleaned ${cleanedKeys} stale runtime key(s)`);
  }
  stopSweeper = startGameSweeper(io, broadcastGameState);
  await bindHttpServerWithRecovery(PORT, HOST);
  console.log(`\n🚀 HEARTS MULTIPLAYER SERVER LIVE at http://localhost:${PORT}\n`);
}

async function shutdown(signal) {
  console.log(`\n${signal} received — shutting down gracefully at ${new Date().toISOString()}`);
  if (typeof stopSweeper === 'function') {
    stopSweeper();
    stopSweeper = null;
    console.log('✅ Game sweeper stopped');
  }
  clearAllRoundAutoAdvanceTimers();
  
  const drainTimeout = setTimeout(() => {
    console.warn('⚠️ Shutdown drain timeout reached');
  }, 5000);

  try {
    await Promise.allSettled([
      new Promise(resolve => httpServer.close(resolve)),
      new Promise(resolve => io.close(resolve))
    ]);
    console.log('✅ HTTP server and Socket.io closed');

    const pool = getPool();
    if (pool && typeof pool.end === 'function') {
      await pool.end();
      console.log('✅ PostgreSQL pool closed');
    }

    const redis = getRedisClient();
    if (redis && typeof redis.quit === 'function') {
      await redis.quit();
      console.log('✅ Redis client closed');
    }
    clearTimeout(drainTimeout);
    process.exit(0);
  } catch (err) {
    clearTimeout(drainTimeout);
    console.error('❌ Graceful shutdown failed:', err.message);
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

start().catch(err => {
  console.error('❌ Failed to start server:', err);
  process.exit(1);
});

function listenAsync(port, host) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      httpServer.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      httpServer.off('error', onError);
      resolve();
    };

    httpServer.once('error', onError);
    httpServer.once('listening', onListening);
    httpServer.listen(port, host);
  });
}

async function cleanupBusyPort(port) {
  // Linux dev cleanup: terminate stale process occupying configured game port.
  await execAsync(`fuser -k ${Number(port)}/tcp`);
}

async function bindHttpServerWithRecovery(port, host) {
  try {
    await listenAsync(port, host);
  } catch (err) {
    if (err?.code !== 'EADDRINUSE') {
      throw err;
    }

    const autoCleanupEnabled = process.env.AUTO_CLEAN_PORT !== 'false';
    if (!autoCleanupEnabled) {
      throw new Error(`EADDRINUSE on ${host}:${port}. Set AUTO_CLEAN_PORT=true to auto-recover.`);
    }

    console.warn(`⚠️ Port ${port} is busy. Attempting stale process cleanup...`);
    try {
      await cleanupBusyPort(port);
    } catch (cleanupErr) {
      throw new Error(`EADDRINUSE on ${host}:${port} and cleanup failed: ${cleanupErr.message}`);
    }

    await listenAsync(port, host);
    console.log(`🧼 Reclaimed port ${port} and resumed startup`);
  }
}
