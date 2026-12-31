import type pg from 'pg';
import { inTransaction } from '../db/pool.js';
import { insertHold } from '../holds/insert-hold.js';
import { chooseSeats, type FreeSeat } from './choose-seats.js';

interface HoldToRelease {
  id: string;
  event_id: string;
}

/**
 * The work of the workers. Finds one hold that is overdue, or that was cancelled while people
 * were waiting. Releases its seats and offers them to the waitlist, all in one transaction.
 * Returns false when there is nothing to do.
 *
 * R10: the row lock means two workers never process the same hold, and SKIP LOCKED lets the
 * second worker take the next one. If a worker crashes, PostgreSQL rolls everything back and
 * the hold still needs a release, so the next check finds it again.
 */
export function releaseNextHold(pool: pg.Pool): Promise<boolean> {
  return inTransaction(pool, async (tx) => {
    // now() is fine here, unlike in confirm: it is never later than the real time, so a hold
    // cannot expire early. It also lets PostgreSQL use the index on expires_at.
    const { rows } = await tx.query<HoldToRelease>(
      `SELECT id, event_id FROM holds
       WHERE (status = 'active' AND expires_at <= now()) OR release_pending
       ORDER BY expires_at LIMIT 1
       FOR UPDATE SKIP LOCKED`,
    );
    const hold = rows[0];
    if (!hold) return false;

    await tx.query(
      `UPDATE holds SET release_pending = false,
              status = CASE WHEN status = 'active' THEN 'expired' ELSE status END
       WHERE id = $1`,
      [hold.id],
    );
    const freeBySection = await freeAndLockSections(tx, hold);
    for (const [section, freeSeats] of freeBySection) {
      await offerToWaitlist(tx, hold.event_id, section, freeSeats);
    }
    return true;
  });
}

/** Puts the seats of a hold back on sale. Locks them in the same order as everybody else. */
export async function freeSeats(tx: pg.PoolClient, holdId: string): Promise<void> {
  await tx.query('SELECT 1 FROM seats WHERE hold_id = $1 ORDER BY id FOR UPDATE', [holdId]);
  await tx.query('UPDATE seats SET hold_id = NULL WHERE hold_id = $1', [holdId]);
}

/**
 * Locks every seat in the sections of this hold, so nobody can take a free seat while we
 * choose, and frees the seats of the hold. Returns the free seats of each section.
 */
async function freeAndLockSections(tx: pg.PoolClient, hold: HoldToRelease) {
  const { rows: seats } = await tx.query<FreeSeat & { section: string; hold_id: string | null }>(
    `SELECT id, section, row, number, hold_id FROM seats
     WHERE event_id = $1 AND section IN (SELECT section FROM seats WHERE hold_id = $2)
     ORDER BY id FOR UPDATE`,
    [hold.event_id, hold.id],
  );
  await tx.query('UPDATE seats SET hold_id = NULL WHERE hold_id = $1', [hold.id]);

  const free = seats.filter((seat) => seat.hold_id === null || seat.hold_id === hold.id);
  return Map.groupBy(free, (seat) => seat.section);
}

/**
 * R7: goes through the waiting entries in the order they joined. Each one that fits gets an
 * offer: a normal 10-minute hold. Seats that nobody takes simply stay free.
 *
 * Rare case: two workers offer to the same two users in two sections, in opposite order. They
 * then wait for each other on the "one active hold" index. PostgreSQL stops one of them after
 * a second, everything it did is rolled back, and the worker loop tries again.
 */
async function offerToWaitlist(
  tx: pg.PoolClient,
  eventId: string,
  section: string,
  freeSeats: FreeSeat[],
): Promise<void> {
  let free = freeSeats;
  let lastSeq = '0'; // bigint, which pg returns as a string
  while (free.length > 0) {
    const { rows } = await tx.query<{ id: string; seq: string; user_id: string; count: number }>(
      `SELECT id, seq, user_id, count FROM waitlist_entries
       WHERE event_id = $1 AND section = $2 AND status = 'waiting' AND seq > $3 AND count <= $4
       ORDER BY seq LIMIT 1
       FOR UPDATE`,
      [eventId, section, lastSeq, free.length],
    );
    const entry = rows[0];
    if (!entry) return;
    lastSeq = entry.seq;

    const chosen = chooseSeats(free, entry.count).map((seat) => seat.id);
    const offer = await insertHold(tx, {
      eventId,
      userId: entry.user_id,
      seatIds: chosen,
      fromWaitlist: true,
    });
    // This user already has an active hold (R2). They keep their place for the next release.
    if (!offer) continue;

    await tx.query(`UPDATE waitlist_entries SET status = 'offered', hold_id = $1 WHERE id = $2`, [
      offer.id,
      entry.id,
    ]);
    free = free.filter((seat) => !chosen.includes(seat.id));
  }
}
