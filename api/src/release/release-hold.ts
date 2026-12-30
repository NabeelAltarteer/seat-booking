import type pg from 'pg';
import { inTransaction } from '../db/pool.js';

/**
 * Finds one overdue hold, marks it expired and releases its seats, all in one transaction.
 * Returns false when there is nothing to do.
 *
 * R10: the row lock means two workers never process the same hold, and SKIP LOCKED lets the
 * second worker take the next one. If a worker crashes, PostgreSQL rolls everything back and
 * the hold is still overdue, so the next check finds it again.
 */
export function releaseNextHold(pool: pg.Pool): Promise<boolean> {
  return inTransaction(pool, async (tx) => {
    // now() is fine here, unlike in confirm: it is never later than the real time, so a hold
    // cannot expire early. It also lets PostgreSQL use the index on expires_at.
    const { rows } = await tx.query<{ id: string }>(
      `SELECT id FROM holds
       WHERE status = 'active' AND expires_at <= now()
       ORDER BY expires_at LIMIT 1
       FOR UPDATE SKIP LOCKED`,
    );
    const hold = rows[0];
    if (!hold) return false;

    await tx.query(`UPDATE holds SET status = 'expired' WHERE id = $1`, [hold.id]);
    await freeSeats(tx, hold.id);
    return true;
  });
}

/** Puts the seats of a hold back on sale. Locks them in the same order as everybody else. */
export async function freeSeats(tx: pg.PoolClient, holdId: string): Promise<void> {
  await tx.query('SELECT 1 FROM seats WHERE hold_id = $1 ORDER BY id FOR UPDATE', [holdId]);
  await tx.query('UPDATE seats SET hold_id = NULL WHERE hold_id = $1', [holdId]);
}
