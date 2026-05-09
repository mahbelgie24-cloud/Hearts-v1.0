/**
 * src/db/pool.js
 * Singleton PostgreSQL connection pool.
 */
import pg from 'pg';

let pool = null;

export function getPool() {
  if (process.env.DB_TYPE === 'mock') {
    return {
      query: async (text, params) => {
        console.log(`[MockDB] Executing: ${text.slice(0, 50)}...`);
        if (text.includes('INSERT INTO users')) return { rows: [{ id: 'mock-uuid', username: params[0], display_name: params[1] }] };
        if (text.includes('SELECT') && text.includes('users')) return { rows: [] };
        return { rows: [], rowCount: 0 };
      },
      connect: async () => ({
        query: async () => ({ rows: [{ id: 'mock-id' }] }),
        release: () => {},
      })
    };
  }
  
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('❌ MISSING_CONFIG: DATABASE_URL environment variable is not set.');
    }

    pool = new pg.Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 2_000,
      ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
    });

    pool.on('error', (err) => {
      console.error('❌ PostgreSQL pool error:', err.message);
    });
  }
  return pool;
}

export async function testConnection() {
  if (process.env.DB_TYPE === 'mock') {
    console.log('✅ Running in MOCK DATABASE mode (Memory Only)');
    return;
  }
  try {
    const client = await getPool().connect();
    try {
      await client.query('SELECT 1');
      console.log('✅ PostgreSQL connected successfully');
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('❌ PostgreSQL Connection Failed:', err.message);
    throw err;
  }
}
