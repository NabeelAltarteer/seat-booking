import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  api,
  bookAllExcept,
  cancel,
  expireIn,
  findDoubleOwnedSeats,
  hold,
  joinWaitlist,
  newEvent,
  newUser,
  pool,
  seatStatus,
  waitUntil,
} from './helpers.js';

let eventId: string;
beforeEach(async () => {
  eventId = await newEvent();
});
afterAll(() => pool.end());

const me = async (userId: string) => (await api(userId, 'GET', '/me')).body;
const waitForOffer = (userId: string) =>
  waitUntil(async () => (await me(userId)).activeHold?.fromWaitlist === true, 5_000);

test('join, position, join twice, leave', async () => {
  const [first, second] = [newUser(), newUser()];
  const entry = await joinWaitlist(first, eventId, 'B', 2);
  expect(entry.status).toBe(201);
  expect(entry.body).toEqual({
    entryId: expect.any(String),
    section: 'B',
    count: 2,
    status: 'waiting',
    position: 1,
  });
  expect((await joinWaitlist(second, eventId, 'B')).body.position).toBe(2);
  expect((await joinWaitlist(second, eventId, 'C')).body.position).toBe(1);

  const twice = await joinWaitlist(first, eventId, 'B', 1);
  expect(twice.status).toBe(409);
  expect(twice.body.error.code).toBe('ALREADY_ON_WAITLIST');

  expect((await api(second, 'DELETE', `/waitlist/${entry.body.entryId}`)).status).toBe(404);
  expect((await api(first, 'DELETE', `/waitlist/${entry.body.entryId}`)).status).toBe(204);
  expect((await me(second)).waitlist[0].position).toBe(1); // moved up
});

test.each([
  { section: 'Z', count: 1 },
  { section: 'A', count: 0 },
  { section: 'A', count: 7 },
  { section: 'A', count: 1.5 },
  { section: 'A' },
])('refuses %o', async (body) => {
  const { status, body: answer } = await api(
    newUser(),
    'POST',
    `/events/${eventId}/waitlist`,
    body,
  );
  expect(status).toBe(400);
  expect(answer.error.code).toBe('INVALID_REQUEST');
});

test('R7: after an expiry, the first entry that fits gets adjacent seats', async () => {
  const [owner, tooBig, fits, later] = [newUser(), newUser(), newUser(), newUser()];
  await bookAllExcept(eventId, 'A', ['A-1-1', 'A-1-2']);
  const { body } = await hold(owner, eventId, ['A-1-1', 'A-1-2']);
  await joinWaitlist(tooBig, eventId, 'A', 3);
  await joinWaitlist(fits, eventId, 'A', 2);
  await joinWaitlist(later, eventId, 'A', 1);

  await expireIn(body.holdId, 0);
  await waitForOffer(fits);

  const mine = await me(fits);
  expect(mine.activeHold.seatIds).toEqual(['A-1-1', 'A-1-2']);
  expect(mine.waitlist).toMatchObject([{ status: 'offered', position: null }]);
  expect((await me(tooBig)).waitlist).toMatchObject([{ status: 'waiting', position: 1 }]);
  expect((await me(later)).waitlist).toMatchObject([{ status: 'waiting', position: 2 }]);

  // An offer is a normal hold and can be confirmed.
  const confirm = await api(fits, 'POST', `/holds/${mine.activeHold.holdId}/confirm`);
  expect(confirm.status).toBe(200);
});

test('one release can serve several entries, and the rest goes back on sale', async () => {
  const [owner, first, second] = [newUser(), newUser(), newUser()];
  const seatIds = ['A-1-1', 'A-1-2', 'A-1-3', 'A-1-4'];
  await bookAllExcept(eventId, 'A', seatIds);
  const { body } = await hold(owner, eventId, seatIds);
  await joinWaitlist(first, eventId, 'A', 2);
  await joinWaitlist(second, eventId, 'A', 1);

  await expireIn(body.holdId, 0);
  await waitForOffer(second);

  expect((await me(first)).activeHold.seatIds).toEqual(['A-1-1', 'A-1-2']);
  expect((await me(second)).activeHold.seatIds).toEqual(['A-1-3']);
  expect(await seatStatus(newUser(), eventId, 'A-1-4')).toBe('free');
});

test('a waiting user who already has a hold is skipped and keeps their place', async () => {
  const [owner, busy, next] = [newUser(), newUser(), newUser()];
  await bookAllExcept(eventId, 'A', ['A-1-1']);
  const { body } = await hold(owner, eventId, ['A-1-1']);
  await joinWaitlist(busy, eventId, 'A');
  await joinWaitlist(next, eventId, 'A');
  const other = await hold(busy, eventId, ['B-1-1']);

  await cancel(owner, body.holdId);
  await waitForOffer(next);
  expect((await me(busy)).waitlist).toMatchObject([{ status: 'waiting', position: 1 }]);

  // Once the busy user is free again, the next release goes to them.
  await cancel(busy, other.body.holdId);
  await cancel(next, (await me(next)).activeHold.holdId);
  await waitForOffer(busy);
});

test('after a cancel, nobody can take the seat before the person who is waiting', async () => {
  const [owner, waiting] = [newUser(), newUser()];
  await bookAllExcept(eventId, 'A', ['A-1-1']);
  const { body } = await hold(owner, eventId, ['A-1-1']);
  await joinWaitlist(waiting, eventId, 'A');

  expect((await cancel(owner, body.holdId)).status).toBe(204);
  const grabs = await Promise.all(
    Array.from({ length: 20 }, () => hold(newUser(), eventId, ['A-1-1'])),
  );

  expect(new Set(grabs.map((grab) => grab.status))).toEqual(new Set([409]));
  await waitForOffer(waiting);
});

test('if no entry fits, the seats go back on sale', async () => {
  const [owner, tooBig] = [newUser(), newUser()];
  await bookAllExcept(eventId, 'A', ['A-1-1']);
  const { body } = await hold(owner, eventId, ['A-1-1']);
  await joinWaitlist(tooBig, eventId, 'A', 2);
  await cancel(owner, body.holdId);
  await waitUntil(async () => (await seatStatus(owner, eventId, 'A-1-1')) === 'free', 5_000);
});

test('busy sections: 40 releases at once, people waiting in two sections', async () => {
  const seatIds = (section: string) =>
    Array.from({ length: 20 }, (_, i) => `${section}-${1 + Math.floor(i / 10)}-${1 + (i % 10)}`);
  await bookAllExcept(eventId, 'A', seatIds('A'));
  await bookAllExcept(eventId, 'B', seatIds('B'));
  const owners = await Promise.all(
    [...seatIds('A'), ...seatIds('B')].map(async (seatId) => {
      const userId = newUser();
      return { userId, holdId: (await hold(userId, eventId, [seatId])).body.holdId as string };
    }),
  );
  // Everybody waits in both sections, joining in random order.
  const waiting = Array.from({ length: 30 }, () => `waiting-${randomUUID()}`);
  await Promise.all(
    waiting.flatMap((userId) => ['A', 'B'].map((s) => joinWaitlist(userId, eventId, s))),
  );

  // Half of the holds expire and half are cancelled, all at the same moment.
  await Promise.all(
    owners.map(({ userId, holdId }, i) =>
      i % 2 === 0 ? expireIn(holdId, 0) : cancel(userId, holdId),
    ),
  );
  await waitUntil(async () => {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM holds WHERE event_id = $1
         AND (release_pending OR (status = 'active' AND NOT from_waitlist))`,
      [eventId],
    );
    return rowCount === 0;
  }, 20_000);

  // 40 seats, 30 people, one active hold each: everybody has exactly one offer.
  const { rows } = await pool.query(
    `SELECT user_id, count(*)::int AS offers FROM holds
     WHERE event_id = $1 AND from_waitlist GROUP BY user_id`,
    [eventId],
  );
  expect(rows).toHaveLength(30);
  expect(rows.every((row) => row.offers === 1)).toBe(true);
  expect(await findDoubleOwnedSeats(eventId)).toEqual([]);
});
