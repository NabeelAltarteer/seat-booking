// Load script: 1,000 users try to hold 1 to 4 random free seats and confirm them.
//   npm run load          the users start spread over 60 seconds
//   npm run load -- 5     they all start within 5 seconds, which is much harder
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { createEvent } from '../src/db/create-event.js';
import { createPool } from '../src/db/pool.js';

const USERS = 1000;
const START_WINDOW_SECONDS = Number(process.argv[2] ?? 60);
const API_URL = process.env.API_URL ?? 'http://localhost:8080';
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://booking:booking@127.0.0.1:55432/booking';

if (!(START_WINDOW_SECONDS >= 0 && START_WINDOW_SECONDS <= 60)) {
  throw new Error('The start window must be 0 to 60 seconds');
}

const responseTimes: number[] = [];
const failures = new Map<string, number>();
const users = { booked: 0, failed: 0, soldOut: 0 };

/** Sends one request, measures it and counts a failure by its error code. */
async function send<T>(userId: string, method: string, path: string, body?: unknown) {
  const start = performance.now();
  let error: string;
  try {
    const response = await fetch(API_URL + path, {
      method,
      headers: { 'X-User-Id': userId, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (response.ok) return data as T;
    error = `${response.status} ${data?.error?.code ?? 'NOT_JSON'}`;
  } catch (cause) {
    error = `no response (${(cause as Error).message})`;
  } finally {
    responseTimes.push(performance.now() - start);
  }
  failures.set(error, (failures.get(error) ?? 0) + 1);
  return null;
}

function pickRandom(items: string[], count: number): string[] {
  const rest = [...items];
  const picked: string[] = [];
  while (picked.length < count && rest.length > 0) {
    picked.push(...rest.splice(Math.floor(Math.random() * rest.length), 1));
  }
  return picked;
}

async function simulateUser(eventId: string, userId: string): Promise<keyof typeof users> {
  await sleep(Math.random() * START_WINDOW_SECONDS * 1000);
  type Seat = { seatId: string; status: string };
  const seats = await send<Seat[]>(userId, 'GET', `/events/${eventId}/seats`);
  if (!seats) return 'failed';
  const free = seats.filter((seat) => seat.status === 'free').map((seat) => seat.seatId);
  if (free.length === 0) return 'soldOut';

  const seatIds = pickRandom(free, 1 + Math.floor(Math.random() * 4));
  const hold = await send<{ holdId: string }>(userId, 'POST', `/events/${eventId}/holds`, {
    seatIds,
  });
  if (!hold) return 'failed';
  const booking = await send(userId, 'POST', `/holds/${hold.holdId}/confirm`);
  return booking ? 'booked' : 'failed';
}

const pool = createPool(DATABASE_URL, 2);
const eventId = `load-${randomUUID()}`; // a new event each time, so every run starts with 500 free seats
await createEvent(pool, eventId, 'Load test');

console.log(`${USERS} users start within ${START_WINDOW_SECONDS} seconds...`);
const start = performance.now();
await Promise.all(
  Array.from({ length: USERS }, async (_, i) => {
    users[await simulateUser(eventId, `load-user-${i}-${eventId.slice(5, 13)}`)]++;
  }),
);
const runTime = (performance.now() - start) / 1000;

// Counted in the database, from the bookings and the seats that each hold was given.
// It does not use seats.hold_id, the column that is supposed to prevent double bookings.
const { rows } = await pool.query<{ booked: number; double: number }>(
  `SELECT count(*)::int AS booked, (count(*) FILTER (WHERE times > 1))::int AS double
   FROM (
     SELECT seat_id, count(*) AS times
     FROM bookings JOIN hold_seats USING (hold_id)
     WHERE event_id = $1
     GROUP BY seat_id
   ) AS booked_seats`,
  [eventId],
);
await pool.end();
const { booked, double } = rows[0]!;

responseTimes.sort((a, b) => a - b);
const p95 = responseTimes[Math.ceil(responseTimes.length * 0.95) - 1]!;

console.log(`
Seats booked:             ${booked} of 500
Double bookings found:    ${double} (checked in the database)
Failed requests:          ${[...failures.values()].reduce((sum, n) => sum + n, 0)} of ${responseTimes.length}`);
for (const [code, count] of failures) console.log(`  ${code}: ${count}`);
console.log(`95th percentile response: ${Math.round(p95)} ms
Total run time:           ${runTime.toFixed(1)} s

Users who booked: ${users.booked}, failed: ${users.failed}, found no free seat: ${users.soldOut}`);
process.exitCode = double === 0 ? 0 : 1;
