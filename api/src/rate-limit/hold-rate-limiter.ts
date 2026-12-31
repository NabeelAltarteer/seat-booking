import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';

const LIMIT = 10;
const WINDOW_MS = 60_000;

/**
 * Keeps the times of the user's recent requests in a sorted set. Redis runs a script as one
 * step, so requests on both API instances are counted together and cannot slip in between.
 * Returns 0 when the request is allowed, otherwise the milliseconds to wait.
 */
const SCRIPT = `
  local key, limit, window, id = KEYS[1], tonumber(ARGV[1]), tonumber(ARGV[2]), ARGV[3]
  local time = redis.call('TIME') -- the Redis clock, the same for both API instances
  local now = time[1] * 1000 + math.floor(time[2] / 1000)

  redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
  if redis.call('ZCARD', key) < limit then
    redis.call('ZADD', key, now, id)
    redis.call('PEXPIRE', key, window)
    return 0
  end
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  return oldest[2] + window - now
`;

/** R8: counts one hold request. Returns 0, or the seconds to wait when over the limit. */
export async function countHoldRequest(redis: Redis, userId: string): Promise<number> {
  const key = `hold-requests:${userId}`;
  const waitMs = await redis.eval(SCRIPT, 1, key, LIMIT, WINDOW_MS, randomUUID());
  return Math.ceil(Number(waitMs) / 1000);
}
