import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { runner } from 'node-pg-migrate';
import type pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createEvent } from '../src/db/create-event.js';
import { createPool, inTransaction } from '../src/db/pool.js';
import { insertHold } from '../src/holds/insert-hold.js';
import { bookAllExcept, DATABASE_URL, findDoubleOwnedSeats, pool, waitUntil } from './helpers.js';

// A second database on the same PostgreSQL server. The workers from docker compose do not see
// it, so nobody finishes the work while "our" worker is down.
const databaseName = `t3_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = Object.assign(new URL(DATABASE_URL), { pathname: databaseName }).href;
const EVENT = 'event';
let db: pg.Pool;

beforeAll(async () => {
  await pool.query(`CREATE DATABASE ${databaseName}`);
  await runner({
    databaseUrl,
    dir: 'migrations',
    direction: 'up',
    migrationsTable: 'pgmigrations',
    log: () => undefined,
  });
  db = createPool(databaseUrl);
  await createEvent(db, EVENT, 'T3');
});

afterAll(async () => {
  await db?.end();
  await pool.query(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
  await pool.end();
});

function startProcess(file: string, env: Record<string, string> = {}) {
  return spawn(process.execPath, ['--import', 'tsx', file], {
    env: { ...process.env, DATABASE_URL: databaseUrl, REDIS_URL: 'redis://unused', ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

/** Everything that the release changes. */
async function snapshot() {
  const { rows } = await db.query(
    `SELECT (SELECT json_agg(holds ORDER BY id) FROM holds) AS holds,
            (SELECT json_agg(hold_seats ORDER BY hold_id, seat_id) FROM hold_seats) AS hold_seats,
            (SELECT json_agg(seats ORDER BY id) FROM seats) AS seats,
            (SELECT json_agg(waitlist_entries ORDER BY seq) FROM waitlist_entries) AS waitlist`,
  );
  return rows[0];
}

test('T3: a worker dies after any of its writes, then restarts: one offer per entry', async () => {
  // Four seats become free. Ann and Bob want two each, Carl is too late.
  const seatIds = ['A-1-1', 'A-1-2', 'A-1-3', 'A-1-4'];
  await bookAllExcept(EVENT, 'A', seatIds, db);
  await inTransaction(db, (tx) =>
    insertHold(tx, { eventId: EVENT, userId: 'owner', seatIds, fromWaitlist: false }),
  );
  for (const [userId, count] of [
    ['ann', 2],
    ['bob', 2],
    ['carl', 1],
  ]) {
    await db.query(
      `INSERT INTO waitlist_entries (event_id, user_id, section, count) VALUES ($1, $2, 'A', $3)`,
      [EVENT, userId, count],
    );
  }
  await db.query(`UPDATE holds SET expires_at = clock_timestamp() WHERE user_id = 'owner'`);
  const before = await snapshot();

  // expired + seats freed + 4 writes for each of the two offers = 10 writes.
  const WRITES = 10;
  for (let n = 1; n <= WRITES; n++) {
    const worker = startProcess('test/crashing-worker.ts', { CRASH_AFTER_WRITE: String(n) });
    let output = '';
    worker.stdout.on('data', (chunk) => (output += chunk));
    await once(worker, 'exit');
    expect(output, `the worker must die after write ${n}`).toBe('');
    expect(await snapshot(), `nothing may stay after a crash at write ${n}`).toEqual(before);
  }

  // Restart: two normal workers at the same time.
  const workers = [startProcess('src/worker.ts'), startProcess('src/worker.ts')];
  try {
    await waitUntil(async () => {
      const { rows } = await db.query(`SELECT status FROM holds WHERE user_id = 'owner'`);
      return rows[0].status === 'expired';
    }, 20_000);
    await new Promise((resolve) => setTimeout(resolve, 1500)); // time to do something twice
  } finally {
    for (const worker of workers) worker.kill();
  }

  const { rows: offers } = await db.query(
    `SELECT user_id, array_agg(seat_id ORDER BY seat_id) AS seats, count(DISTINCT holds.id)::int AS offers
     FROM holds JOIN hold_seats ON hold_id = holds.id WHERE from_waitlist
     GROUP BY user_id ORDER BY user_id`,
  );
  expect(offers).toEqual([
    { user_id: 'ann', seats: ['A-1-1', 'A-1-2'], offers: 1 },
    { user_id: 'bob', seats: ['A-1-3', 'A-1-4'], offers: 1 },
  ]);
  const { rows: entries } = await db.query('SELECT status FROM waitlist_entries ORDER BY seq');
  expect(entries.map((entry) => entry.status)).toEqual(['offered', 'offered', 'waiting']);
  expect(await findDoubleOwnedSeats(EVENT, db)).toEqual([]);
});
