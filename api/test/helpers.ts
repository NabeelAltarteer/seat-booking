import { randomUUID } from 'node:crypto';
import { createEvent } from '../src/db/create-event.js';
import { createPool } from '../src/db/pool.js';

// The services that `docker compose up` started.
const API_URL = process.env.API_URL ?? 'http://localhost:8080';
export const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://booking:booking@127.0.0.1:55432/booking';

export const REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:56379';

export const pool = createPool(DATABASE_URL);

/** Every test gets its own event, so tests do not disturb each other or the demo event. */
export async function newEvent(): Promise<string> {
  const id = `test-${randomUUID()}`;
  await createEvent(pool, id, 'Test event');
  return id;
}

export const newUser = () => `user-${randomUUID()}`;

export interface ApiResult {
  status: number;
  body: any; // tests read whatever the API sent
  text: string;
  headers: Headers;
  instance: string | null;
}

export async function api(
  userId: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<ApiResult> {
  const response = await fetch(API_URL + path, {
    method,
    headers: { 'X-User-Id': userId, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text === '' ? null : JSON.parse(text),
    text,
    headers: response.headers,
    instance: response.headers.get('X-Instance'),
  };
}

export const hold = (userId: string, eventId: string, seatIds: string[], key?: string) =>
  api(
    userId,
    'POST',
    `/events/${eventId}/holds`,
    { seatIds },
    key === undefined ? {} : { 'Idempotency-Key': key },
  );

export async function seatStatus(userId: string, eventId: string, seatId: string) {
  const { body } = await api(userId, 'GET', `/events/${eventId}/seats`);
  return body.find((seat: { seatId: string }) => seat.seatId === seatId).status;
}

/** Moves the expiry time, so a test does not wait 10 minutes. */
export async function expireIn(holdId: string, milliseconds: number): Promise<void> {
  await pool.query(
    `UPDATE holds SET expires_at = clock_timestamp() + $2 * interval '1 millisecond' WHERE id = $1`,
    [holdId, milliseconds],
  );
}

export async function waitUntil(check: () => Promise<boolean>, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('waitUntil: timed out');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
