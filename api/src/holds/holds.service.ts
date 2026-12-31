import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type pg from 'pg';
import { AppError, invalidRequest } from '../common/app-error.js';
import { DATABASE } from '../db/db.module.js';
import { inTransaction } from '../db/pool.js';
import { freeSeats } from '../release/release-hold.js';
import { insertHold } from './insert-hold.js';
import type { BookingDto, HoldDto } from './holds.dto.js';

type HoldStatus = 'active' | 'confirmed' | 'expired' | 'cancelled';

/** Create and confirm run inside the transaction of the IdempotencyService. */
@Injectable()
export class HoldsService {
  constructor(@Inject(DATABASE) private readonly pool: pg.Pool) {}

  /** R3: holds all the seats or none of them. */
  async create(
    tx: pg.PoolClient,
    eventId: string,
    userId: string,
    seatIds: string[],
  ): Promise<HoldDto> {
    // Lock the seats. A second request for the same seat waits here, and then sees that
    // it is taken. Everybody locks in the same order, so two requests cannot deadlock.
    const { rows: seats } = await tx.query<{ id: string; hold_id: string | null }>(
      `SELECT id, hold_id FROM seats
       WHERE event_id = $1 AND id = ANY($2)
       ORDER BY id FOR UPDATE`,
      [eventId, seatIds],
    );
    if (seats.length < seatIds.length) await this.failUnknownSeats(tx, eventId);

    // Checked before the seats, so a user who asks again for their own seats
    // reads "you already have a hold" instead of "not free".
    if (await this.hasActiveHold(tx, eventId, userId)) throw activeHoldExists();

    const unavailable = seats.filter((seat) => seat.hold_id !== null).map((seat) => seat.id);
    if (unavailable.length > 0) {
      throw new AppError(409, 'SEAT_UNAVAILABLE', `Not free: ${unavailable.join(', ')}`, {
        unavailable,
      });
    }

    const hold = await insertHold(tx, { eventId, userId, seatIds, fromWaitlist: false });
    // The unique index decides when one user sends two requests at the same moment.
    if (!hold) throw activeHoldExists();
    return { holdId: hold.id, seatIds, status: 'active', expiresAt: hold.expiresAt };
  }

  /** R5: works only while the hold is active and not past its expiry time. */
  async confirm(tx: pg.PoolClient, holdId: string, userId: string): Promise<BookingDto> {
    const hold = await this.lockHold(tx, holdId, userId);
    if (hold.status === 'expired' || (hold.status === 'active' && hold.isOverdue)) {
      throw new AppError(409, 'HOLD_EXPIRED', 'This hold has expired');
    }
    if (hold.status !== 'active') throw holdNotActive(hold.status);

    // The seats keep pointing at this hold, so they turn from held to booked.
    await tx.query(`UPDATE holds SET status = 'confirmed' WHERE id = $1`, [holdId]);
    const { rows } = await tx.query<BookingDto>(
      `INSERT INTO bookings (hold_id) VALUES ($1)
       RETURNING id AS "bookingId",
         ARRAY(SELECT id FROM seats WHERE hold_id = $1 ORDER BY section, row, number) AS "seatIds"`,
      [holdId],
    );
    return rows[0]!;
  }

  /** R6: the user gives the seats back. */
  cancel(holdId: string, userId: string): Promise<void> {
    return inTransaction(this.pool, async (tx) => {
      const hold = await this.lockHold(tx, holdId, userId);
      if (hold.status !== 'active') throw holdNotActive(hold.status);
      if (hold.isOverdue) throw holdNotActive('expired');

      // With people waiting, the seats stay with this hold until a worker offers them.
      // Otherwise somebody else could take them first. With nobody waiting, they are free now.
      const isWaitedFor = await this.isWaitedFor(tx, holdId);
      await tx.query(
        `UPDATE holds SET status = 'cancelled', release_pending = $2 WHERE id = $1`,
        [holdId, isWaitedFor],
      );
      if (!isWaitedFor) await freeSeats(tx, holdId);
    });
  }

  /** Confirm, cancel and expiry all lock the hold first, so only one of them can win. */
  private async lockHold(
    tx: pg.PoolClient,
    holdId: string,
    userId: string,
  ): Promise<{ status: HoldStatus; isOverdue: boolean }> {
    const notFound = new AppError(404, 'HOLD_NOT_FOUND', 'This hold does not exist');
    if (!isUUID(holdId)) throw notFound;

    const { rows } = await tx.query<{ status: HoldStatus }>(
      `SELECT status FROM holds WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [holdId, userId],
    );
    if (!rows[0]) throw notFound;

    // Read the clock in a new statement, after we have the lock: we may have waited for it.
    // clock_timestamp() is the real time. now() would be the start of the transaction.
    const clock = await tx.query<{ isOverdue: boolean }>(
      `SELECT expires_at <= clock_timestamp() AS "isOverdue" FROM holds WHERE id = $1`,
      [holdId],
    );
    return { status: rows[0].status, isOverdue: clock.rows[0]!.isOverdue };
  }

  /** Is anybody waiting for a section of this hold? */
  private async isWaitedFor(tx: pg.PoolClient, holdId: string): Promise<boolean> {
    const { rowCount } = await tx.query(
      `SELECT 1 FROM seats JOIN waitlist_entries AS entry USING (event_id, section)
       WHERE seats.hold_id = $1 AND entry.status = 'waiting' LIMIT 1`,
      [holdId],
    );
    return rowCount !== 0;
  }

  private async hasActiveHold(tx: pg.PoolClient, eventId: string, userId: string) {
    const { rowCount } = await tx.query(
      `SELECT 1 FROM holds WHERE event_id = $1 AND user_id = $2 AND status = 'active'`,
      [eventId, userId],
    );
    return rowCount !== 0;
  }

  private async failUnknownSeats(tx: pg.PoolClient, eventId: string): Promise<never> {
    const { rowCount } = await tx.query('SELECT 1 FROM events WHERE id = $1', [eventId]);
    if (rowCount === 0) throw new AppError(404, 'EVENT_NOT_FOUND', 'This event does not exist');
    throw invalidRequest('One or more seat ids do not exist');
  }
}

const activeHoldExists = () =>
  new AppError(409, 'ACTIVE_HOLD_EXISTS', 'You already have an active hold for this event');

const holdNotActive = (status: HoldStatus) =>
  new AppError(409, 'HOLD_NOT_ACTIVE', `This hold is already ${status}`);
