import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { api, expireIn, hold, newEvent, newUser, pool, seatStatus, waitUntil } from './helpers.js';

let eventId: string;
beforeAll(async () => {
  eventId = await newEvent();
});
afterAll(() => pool.end());

describe('hold', () => {
  test('gives the seats for exactly 10 minutes, shown as mine to me and held to others', async () => {
    const userId = newUser();
    const { status, body } = await hold(userId, eventId, ['A-1-1', 'A-1-2']);

    expect(status).toBe(201);
    expect(body).toMatchObject({ seatIds: ['A-1-1', 'A-1-2'], status: 'active' });
    const { rows } = await pool.query(
      `SELECT expires_at - created_at = interval '10 minutes' AS exact FROM holds WHERE id = $1`,
      [body.holdId],
    );
    expect(rows[0].exact).toBe(true);
    expect(await seatStatus(userId, eventId, 'A-1-1')).toBe('mine');
    expect(await seatStatus(newUser(), eventId, 'A-1-1')).toBe('held');
  });

  test('R3: if one seat is taken, nothing is held', async () => {
    await hold(newUser(), eventId, ['A-2-1']);
    const { status, body } = await hold(newUser(), eventId, ['A-2-1', 'A-2-2']);

    expect(status).toBe(409);
    expect(body.error).toMatchObject({ code: 'SEAT_UNAVAILABLE', unavailable: ['A-2-1'] });
    expect(await seatStatus(newUser(), eventId, 'A-2-2')).toBe('free');
  });

  test.each([
    ['no seats', []],
    ['more than 6', ['A-9-1', 'A-9-2', 'A-9-3', 'A-9-4', 'A-9-5', 'A-9-6', 'A-9-7']],
    ['unknown seat', ['Z-1-1']],
    ['duplicates', ['A-9-1', 'A-9-1']],
  ])('refuses %s', async (_name, seatIds) => {
    const { status, body } = await hold(newUser(), eventId, seatIds);
    expect(status).toBe(400);
    expect(body.error.code).toBe('INVALID_REQUEST');
  });
});

describe('confirm', () => {
  test('books the seats, and only once', async () => {
    const userId = newUser();
    const { body } = await hold(userId, eventId, ['B-1-1']);
    const first = await api(userId, 'POST', `/holds/${body.holdId}/confirm`);
    const second = await api(userId, 'POST', `/holds/${body.holdId}/confirm`);

    expect(first.status).toBe(200);
    expect(first.body).toEqual({ bookingId: expect.any(String), seatIds: ['B-1-1'] });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('HOLD_NOT_ACTIVE');
    expect(await seatStatus(userId, eventId, 'B-1-1')).toBe('booked');

    const me = await api(userId, 'GET', '/me');
    expect(me.body).toMatchObject({ activeHold: null, bookings: [first.body], waitlist: [] });
  });

  test("answers 404 for someone else's hold and for a wrong id", async () => {
    const { body } = await hold(newUser(), eventId, ['B-2-1']);
    for (const id of [body.holdId, 'not-a-uuid']) {
      const result = await api(newUser(), 'POST', `/holds/${id}/confirm`);
      expect(result.status).toBe(404);
      expect(result.body.error.code).toBe('HOLD_NOT_FOUND');
    }
  });
});

describe('cancel', () => {
  test('R6: releases the seats at once', async () => {
    const userId = newUser();
    const { body } = await hold(userId, eventId, ['C-1-1']);

    expect((await api(userId, 'DELETE', `/holds/${body.holdId}`)).status).toBe(204);
    expect((await hold(newUser(), eventId, ['C-1-1'])).status).toBe(201);

    const again = await api(userId, 'DELETE', `/holds/${body.holdId}`);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('HOLD_NOT_ACTIVE');
  });

  test("answers 404 for someone else's hold", async () => {
    const { body } = await hold(newUser(), eventId, ['C-2-1']);
    expect((await api(newUser(), 'DELETE', `/holds/${body.holdId}`)).status).toBe(404);
  });
});

test('the compose workers expire an overdue hold and put its seats back on sale', async () => {
  const userId = newUser();
  const { body } = await hold(userId, eventId, ['D-1-1']);
  await expireIn(body.holdId, 0);

  await waitUntil(async () => (await seatStatus(userId, eventId, 'D-1-1')) === 'free', 3_000);
  const confirm = await api(userId, 'POST', `/holds/${body.holdId}/confirm`);
  expect(confirm.body.error.code).toBe('HOLD_EXPIRED');
});
