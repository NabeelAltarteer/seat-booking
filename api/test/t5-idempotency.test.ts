import { randomUUID } from 'node:crypto';
import { afterAll, expect, test } from 'vitest';
import { api, hold, newEvent, newUser, pool } from './helpers.js';

afterAll(() => pool.end());

async function countHolds(eventId: string): Promise<number> {
  const { rows } = await pool.query(
    'SELECT count(*)::int AS count FROM holds WHERE event_id = $1',
    [eventId],
  );
  return rows[0].count;
}

test('T5: the same request twice gives one hold and identical responses', async () => {
  const eventId = await newEvent();
  const userId = newUser();
  const key = randomUUID();

  const first = await hold(userId, eventId, ['A-1-1', 'A-1-2'], key);
  const second = await hold(userId, eventId, ['A-1-1', 'A-1-2'], key);

  expect(first.status).toBe(201);
  expect(second.status).toBe(201);
  expect(second.text).toBe(first.text); // the same text, not only the same values
  expect(await countHolds(eventId)).toBe(1);
});

test('T5 at the same moment: the second request waits for the first one', async () => {
  const eventId = await newEvent();
  let onBothInstances = 0;
  for (let run = 0; run < 20; run++) {
    const userId = newUser();
    const key = randomUUID();
    const seatId = `B-${1 + Math.floor(run / 10)}-${1 + (run % 10)}`;

    const results = await Promise.all([
      hold(userId, eventId, [seatId], key),
      hold(userId, eventId, [seatId], key),
    ]);

    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(results[1].text).toBe(results[0].text);
    if (results[0].instance !== results[1].instance) onBothInstances++;
  }
  expect(await countHolds(eventId)).toBe(20);
  expect(onBothInstances).toBeGreaterThan(0);
});

test('an error response is repeated too, even when the seat is free again', async () => {
  const eventId = await newEvent();
  const [owner, userId, key] = [newUser(), newUser(), randomUUID()];
  const taken = await hold(owner, eventId, ['A-1-1']);

  const first = await hold(userId, eventId, ['A-1-1'], key);
  await api(owner, 'DELETE', `/holds/${taken.body.holdId}`);
  const second = await hold(userId, eventId, ['A-1-1'], key);

  expect(first.status).toBe(409);
  expect(second.status).toBe(409);
  expect(second.text).toBe(first.text);
  expect((await hold(userId, eventId, ['A-1-1'], randomUUID())).status).toBe(201);
});

test('the same key with a different body answers 422, for another user it is a new key', async () => {
  const eventId = await newEvent();
  const [userId, key] = [newUser(), randomUUID()];
  await hold(userId, eventId, ['A-1-1'], key);

  const reused = await hold(userId, eventId, ['A-1-2'], key);
  expect(reused.status).toBe(422);
  expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  expect((await hold(newUser(), eventId, ['A-1-2'], key)).status).toBe(201);
});

test('a repeated confirm returns the same booking', async () => {
  const eventId = await newEvent();
  const userId = newUser();
  const { body } = await hold(userId, eventId, ['A-1-1']);
  const confirm = () =>
    api(userId, 'POST', `/holds/${body.holdId}/confirm`, undefined, { 'Idempotency-Key': 'c1' });

  const results = await Promise.all([confirm(), confirm()]);
  results.push(await confirm());

  expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
  expect(new Set(results.map((r) => r.text)).size).toBe(1);
});

test('replays do not count towards the rate limit', async () => {
  const eventId = await newEvent();
  const [userId, key] = [newUser(), randomUUID()];
  for (let i = 0; i < 15; i++) {
    expect((await hold(userId, eventId, ['A-1-1'], key)).status).toBe(201);
  }
  expect((await hold(userId, eventId, ['A-1-2'])).status).toBe(409); // not 429
});

test('after 24 hours the key can be used again', async () => {
  const eventId = await newEvent();
  const [userId, key] = [newUser(), randomUUID()];
  const first = await hold(userId, eventId, ['A-1-1'], key);
  await api(userId, 'DELETE', `/holds/${first.body.holdId}`);
  await pool.query(
    `UPDATE idempotency_keys SET created_at = created_at - interval '24 hours' WHERE user_id = $1`,
    [userId],
  );

  const later = await hold(userId, eventId, ['A-1-2'], key);
  expect(later.status).toBe(201);
  expect(later.body.holdId).not.toBe(first.body.holdId);
});
