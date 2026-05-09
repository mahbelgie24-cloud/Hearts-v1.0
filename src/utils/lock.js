/**
 * src/utils/lock.js
 */
import { v4 as uuidv4 } from 'uuid';
import { getRedisClient } from '../config/redis.js';

export async function withLock(lockKey, action, ttl = 5000) {
  const redis = getRedisClient();
  
  if (typeof redis.set !== 'function') {
    throw new Error('LOCK_UNAVAILABLE: Redis required for game actions');
  }

  const lockValue = uuidv4(); // unique per acquisition attempt
  try {
    const acquired = await redis.set(lockKey, lockValue, {
      NX: true,        // only set if not exists
      PX: ttl          // auto-expire in ms
    });

    if (!acquired) {
      // Lock is held by another process — reject, do not wait
      throw new Error(`LOCK_CONTENTION: ${lockKey} is currently locked`);
    }

    try {
      return await action();
    } finally {
      // Release ONLY if we still own the lock (check value before delete)
      const currentValue = await redis.get(lockKey);
      if (currentValue === lockValue) {
        await redis.del(lockKey);
      }
    }
  } catch (e) {
    // Propagate lock errors (UNAVAILABLE, CONTENTION) or action errors
    throw e;
  }
}
