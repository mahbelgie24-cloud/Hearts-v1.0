/**
 * src/db/migrate.js
 */
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { readdir, readFile } from 'fs/promises';
import { getPool } from './pool.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export async function runMigrations() {
  if (process.env.DB_TYPE === 'mock') {
    console.log('⏭  Skipping migrations (Mock Mode)');
    return;
  }
  
  const pool = getPool();
  const client = await pool.connect();

  try {
    console.log('📦 Starting migrations...');

    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        id         SERIAL PRIMARY KEY,
        filename   VARCHAR(255) UNIQUE NOT NULL,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    const migrationsDir = join(__dirname, 'migrations');
    const files = (await readdir(migrationsDir))
      .filter(f => f.endsWith('.sql'))
      .sort();

    let appliedCount = 0;
    let skippedCount = 0;

    for (const filename of files) {
      const { rowCount } = await client.query(
        'SELECT 1 FROM _migrations WHERE filename = $1',
        [filename]
      );

      if (rowCount > 0) {
        console.log(`⏭  Skipped: ${filename}`);
        skippedCount++;
        continue;
      }

      const filePath = join(migrationsDir, filename);
      const sql = await readFile(filePath, 'utf8');

      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query(
          'INSERT INTO _migrations (filename) VALUES ($1)',
          [filename]
        );
        await client.query('COMMIT');
        console.log(`✅ Applied: ${filename}`);
        appliedCount++;
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`❌ Failed: ${filename}`);
        throw err;
      }
    }

    console.log(`📦 Migrations complete: ${appliedCount} applied, ${skippedCount} skipped`);
  } finally {
    client.release();
  }
}
