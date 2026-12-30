import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, expect, test } from 'vitest';
import { inTransaction } from '../src/db/pool.js';
import { releaseNextHold } from '../src/release/release-hold.js';
import { api, expireIn, hold, newEvent, newUser, pool, waitUntil } from './helpers.js';

afterAll(() => pool.end());

/** The final state, read from the database. */
async function readState(holdId: string) {
  const { rows } = await pool.query<{ status: string; bookings: number; seats: number }>(
    `SELECT status,
            (SELECT count(*)::int FROM bookings WHERE hold_id = $1) AS bookings,
            (SELECT count(*)::int FROM seats WHERE hold_id = $1) AS seats
     FROM holds WHERE id = $1`,
    [holdId],
  );
  return rows[0]!;
}

test('T2: confirm and expiry at the same moment, 50 times, always one clear result', async () => {
  const eventId = await newEvent();
  const wins = { confirm: 0, expiry: 0 };

  for (let run = 0; run < 50; run++) {
    const userId = newUser();
    const { body } = await hold(userId, eventId, ['A-1-1', 'A-1-2']);
    // A confirm needs some milliseconds to reach the database, so it leaves 0 to 24 ms before
    // the expiry. Some arrive just in time and some just too late.
    const confirmOffset = -(run % 25);
    await expireIn(body.holdId, 60);

    const [confirm] = await Promise.all([
      sleep(60 + confirmOffset).then(() => api(userId, 'POST', `/holds/${body.holdId}/confirm`)),
      sleep(60).then(() => releaseNextHold(pool)), // the compose workers are racing too
    ]);
    // If the worker skipped the hold because the confirm had locked it, the next check takes it.
    await waitUntil(async () => (await readState(body.holdId)).status !== 'active');

    const state = await readState(body.holdId);
    if (confirm.status === 200) {
      wins.confirm++;
      expect(state).toEqual({ status: 'confirmed', bookings: 1, seats: 2 });
      // Free the seats for the next run.
      await pool.query('UPDATE seats SET hold_id = NULL WHERE hold_id = $1', [body.holdId]);
    } else {
      wins.expiry++;
      expect(confirm.body.error.code).toBe('HOLD_EXPIRED');
      expect(state).toEqual({ status: 'expired', bookings: 0, seats: 0 });
    }
  }

  console.log('T2 winners:', wins);
  expect(wins.confirm).toBeGreaterThan(0);
  expect(wins.expiry).toBeGreaterThan(0);
});

test('a confirm that waits for the lock until after the expiry is refused', async () => {
  const eventId = await newEvent();
  const userId = newUser();
  const { body } = await hold(userId, eventId, ['A-1-1']);

  const confirm = await inTransaction(pool, async (tx) => {
    await tx.query('SELECT 1 FROM holds WHERE id = $1 FOR UPDATE', [body.holdId]);
    await tx.query(
      `UPDATE holds SET expires_at = clock_timestamp() + interval '300 ms' WHERE id = $1`,
      [body.holdId],
    );
    const waiting = api(userId, 'POST', `/holds/${body.holdId}/confirm`); // sent in time
    await sleep(600);
    return { waiting };
  });

  const result = await confirm.waiting;
  expect(result.status).toBe(409);
  expect(result.body.error.code).toBe('HOLD_EXPIRED');
});
