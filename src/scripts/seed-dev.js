#!/usr/bin/env node
/**
 * Development seed script.
 * Creates deterministic local QA users.
 * Run: npm run seed:dev
 */
import bcrypt from 'bcrypt';
import { getPool } from '../db/pool.js';

const TEST_PASSWORD = 'password123';
const TEST_USERS = [
  { username: 'alice', display_name: 'Alice', email: 'alice@dev.local' },
  { username: 'bob', display_name: 'Bob', email: 'bob@dev.local' },
  { username: 'carol', display_name: 'Carol', email: 'carol@dev.local' },
  { username: 'dave', display_name: 'Dave', email: 'dave@dev.local' }
];

async function seed() {
  if (process.env.NODE_ENV === 'production') {
    console.error('ABORT: seed script must not run in production');
    process.exit(1);
  }

  console.log('Seeding development database...');
  const pool = getPool();
  const hash = await bcrypt.hash(TEST_PASSWORD, 12);

  for (const user of TEST_USERS) {
    await pool.query(`
      INSERT INTO users (username, display_name, email, password_hash, password_changed_at, requires_password_reset)
      VALUES ($1, $2, $3, $4, NOW(), FALSE)
      ON CONFLICT (username) DO UPDATE
        SET display_name = EXCLUDED.display_name,
            email = EXCLUDED.email,
            password_hash = EXCLUDED.password_hash,
            password_changed_at = NOW(),
            requires_password_reset = FALSE
    `, [user.username, user.display_name, user.email, hash]);
  }

  console.log('✅ Test users created:');
  TEST_USERS.forEach(user => console.log(`   ${user.username} / ${TEST_PASSWORD}`));
  console.log('\nReady to test. Start the server and log in.');
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
