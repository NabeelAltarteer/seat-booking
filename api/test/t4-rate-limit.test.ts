import { Redis } from 'ioredis';
import { afterAll, expect, test } from 'vitest';
import { api, hold, newEvent, newUser, pool, REDIS_URL } from './helpers.js';

const redis = new Redis(REDIS_URL);
afterAll(async () => {
  redis.disconnect();
  await pool.end();
});

const isAccepted = (result: { status: number }) => result.status !== 429;

test('T4: of 15 hold requests by one user, exactly 10 are accepted', async () => {
  const eventId = await newEvent();
  const userId = newUser();

  const results = [];
  for (let i = 0; i < 15; i++) {
    const result = await hold(userId, eventId, ['A-1-1']);
    results.push(result);
    // Only one active hold is allowed, so give it back before the next request.
    if (result.status === 201) await api(userId, 'DELETE', `/holds/${result.body.holdId}`);
  }

  expect(results.map((r) => r.status)).toEqual([...Array(10).fill(201), ...Array(5).fill(429)]);
  for (const { body, headers } of results.slice(10)) {
    expect(body.error.code).toBe('RATE_LIMITED');
    expect(Number(headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    expect(Number(headers.get('Retry-After'))).toBeLessThanOrEqual(60);
  }
});

test('T4 at the same moment: still exactly 10, and other users are not affected', async () => {
  const eventId = await newEvent();
  const userId = newUser();

  const results = await Promise.all(
    Array.from({ length: 15 }, () => hold(userId, eventId, ['A-1-1'])),
  );

  const accepted = results.filter(isAccepted);
  expect(accepted).toHaveLength(10);
  expect(new Set(accepted.map((r) => r.instance)).size).toBe(2); // counted across both instances
  expect((await hold(newUser(), eventId, ['A-1-2'])).status).toBe(201);
});

test('one new request is allowed when the oldest one is more than a minute old', async () => {
  const eventId = await newEvent();
  const userId = newUser();
  for (let i = 0; i < 10; i++) await hold(userId, eventId, ['Z-1-1']); // a 400 also counts
  expect((await hold(userId, eventId, ['A-1-1'])).status).toBe(429);

  // Make the oldest request one minute older instead of waiting.
  const key = `hold-requests:${userId}`;
  const [oldest] = await redis.zrange(key, 0, 0);
  await redis.zincrby(key, -60_000, oldest!);

  expect((await hold(userId, eventId, ['A-1-1'])).status).toBe(201);
  expect((await hold(userId, eventId, ['A-1-1'])).status).toBe(429);
});
