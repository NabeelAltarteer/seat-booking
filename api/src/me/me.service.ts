import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { DATABASE } from '../db/db.module.js';
import type { BookingDto } from '../holds/holds.dto.js';
import { WaitlistService } from '../waitlist/waitlist.service.js';
import type { ActiveHoldDto, MeDto } from './me.dto.js';

const SEAT_IDS = `ARRAY(SELECT id FROM seats WHERE hold_id = holds.id ORDER BY section, row, number)`;

@Injectable()
export class MeService {
  constructor(
    @Inject(DATABASE) private readonly pool: pg.Pool,
    private readonly waitlist: WaitlistService,
  ) {}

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
      this.waitlist.listForUser(userId),
      this.pool.query<{ serverTime: Date }>('SELECT clock_timestamp() AS "serverTime"'),
    ]);
    return {
      activeHold: holds.rows[0] ?? null,
      bookings: bookings.rows,
      waitlist,
      serverTime: clock.rows[0]!.serverTime,
    };
  }
}
