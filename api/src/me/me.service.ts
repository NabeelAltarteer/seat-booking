import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { DATABASE } from '../db/db.module.js';
import type { BookingDto } from '../holds/holds.dto.js';
import type { ActiveHoldDto, MeDto, MyWaitlistEntryDto } from './me.dto.js';

const SEAT_IDS = `ARRAY(SELECT id FROM seats WHERE hold_id = holds.id ORDER BY section, row, number)`;

@Injectable()
export class MeService {
  constructor(@Inject(DATABASE) private readonly pool: pg.Pool) {}

  async getMe(userId: string): Promise<MeDto> {
    const [holds, bookings, waitlist, clock] = await Promise.all([
      this.pool.query<ActiveHoldDto>(
        `SELECT id AS "holdId", ${SEAT_IDS} AS "seatIds",
                expires_at AS "expiresAt", from_waitlist AS "fromWaitlist"
         FROM holds
         WHERE user_id = $1 AND status = 'active' AND expires_at > clock_timestamp()
         ORDER BY created_at DESC LIMIT 1`,
        [userId],
      ),
      this.pool.query<BookingDto>(
        `SELECT bookings.id AS "bookingId", ${SEAT_IDS} AS "seatIds"
         FROM bookings JOIN holds ON holds.id = bookings.hold_id
         WHERE holds.user_id = $1
         ORDER BY bookings.created_at`,
        [userId],
      ),
      this.pool.query<MyWaitlistEntryDto>(
        `SELECT id AS "entryId", section, count, status,
                CASE WHEN status = 'waiting' THEN (
                  SELECT count(*)::int FROM waitlist_entries AS ahead
                  WHERE ahead.event_id = mine.event_id AND ahead.section = mine.section
                    AND ahead.status = 'waiting' AND ahead.seq <= mine.seq
                ) END AS position
         FROM waitlist_entries AS mine
         WHERE user_id = $1 AND status <> 'cancelled'
         ORDER BY seq`,
        [userId],
      ),
      this.pool.query<{ serverTime: Date }>('SELECT clock_timestamp() AS "serverTime"'),
    ]);
    return {
      activeHold: holds.rows[0] ?? null,
      bookings: bookings.rows,
      waitlist: waitlist.rows,
      serverTime: clock.rows[0]!.serverTime,
    };
  }
}
