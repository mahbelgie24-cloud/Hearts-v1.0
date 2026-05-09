/**
 * src/utils/runtime.cleanup.js
 * Clears transient runtime keys left by unclean shutdowns.
 */
import { getRedisClient } from '../config/redis.js';

const TRANSIENT_PATTERNS = ['lock:room:*', 'bot:running:*', 'room:pending:*'];

export async function cleanupTransientRuntimeKeys() {
  const redis = getRedisClient();
  let deleted = 0;

  for (const pattern of TRANSIENT_PATTERNS) {
    const keys = await redis.keys(pattern);
    if (!keys.length) continue;

    for (const key of keys) {
      deleted += await redis.del(key);
    }
  }

  return deleted;
}
