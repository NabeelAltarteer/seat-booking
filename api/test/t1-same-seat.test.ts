import { afterAll, expect, test } from 'vitest';
import { hold, newEvent, newUser, pool } from './helpers.js';

afterAll(() => pool.end());

// Five rounds: in the first one the API is still opening database connections, so the
// requests overlap less. The later rounds are the hard ones.
test.each(['B-4-1', 'B-4-2', 'B-4-3', 'B-4-4', 'B-4-5'])(
  'T1: 200 users ask for seat %s at once, exactly one gets it',
  async (seatId) => {
    const eventId = await newEvent();

    const results = await Promise.all(
      Array.from({ length: 200 }, () => hold(newUser(), eventId, [seatId])),
    );

    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    const rejected = results.filter((r) => r.status === 409);
    expect(rejected).toHaveLength(199);
    for (const { body } of rejected) {
      expect(body.error).toMatchObject({ code: 'SEAT_UNAVAILABLE', unavailable: [seatId] });
    }
    const { rows } = await pool.query('SELECT status FROM holds WHERE event_id = $1', [eventId]);
    expect(rows).toEqual([{ status: 'active' }]);
    expect(new Set(results.map((r) => r.instance)).size).toBe(2); // both API instances took part
  },
);

test('overlapping groups of seats in random order: no deadlock, no seat given twice', async () => {
  const eventId = await newEvent();
  const seatIds = Array.from({ length: 10 }, (_, i) => `A-1-${i + 1}`);

  const results = await Promise.all(
    Array.from({ length: 200 }, () => {
      const shuffled = [...seatIds].sort(() => Math.random() - 0.5);
      return hold(newUser(), eventId, shuffled.slice(0, 3));
    }),
  );

  expect(new Set(results.map((r) => r.status))).toEqual(new Set([201, 409]));
  const given = results.filter((r) => r.status === 201).flatMap((r) => r.body.seatIds);
  expect(new Set(given).size).toBe(given.length);
});

test('R2: one user sends 9 holds for different seats at once, exactly one works', async () => {
  const eventId = await newEvent();
  const userId = newUser();

  // Fewer than the rate limit of 10 per minute.
  const results = await Promise.all(
    Array.from({ length: 9 }, (_, i) => hold(userId, eventId, [`C-1-${i + 1}`])),
  );

  expect(results.filter((r) => r.status === 201)).toHaveLength(1);
  const rejected = results.filter((r) => r.status === 409);
  expect(rejected).toHaveLength(8);
  for (const { body } of rejected) expect(body.error.code).toBe('ACTIVE_HOLD_EXISTS');
});
