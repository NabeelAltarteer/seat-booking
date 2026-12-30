import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { AppError } from '../common/app-error.js';
import { DATABASE } from '../db/db.module.js';
import type { EventDto, SeatDto } from './events.dto.js';

@Injectable()
export class EventsService {
  constructor(@Inject(DATABASE) private readonly pool: pg.Pool) {}

  async getEvent(eventId: string): Promise<EventDto> {
    const { rows } = await this.pool.query<EventDto>(
      `SELECT id, name, starts_at AS "startsAt", timezone,
              ARRAY(SELECT DISTINCT section FROM seats WHERE event_id = events.id ORDER BY section) AS sections
       FROM events WHERE id = $1`,
      [eventId],
    );
    if (!rows[0]) throw new AppError(404, 'EVENT_NOT_FOUND', 'This event does not exist');
    return rows[0];
  }

  async getSeats(eventId: string, userId: string): Promise<SeatDto[]> {
    const { rows } = await this.pool.query<SeatDto>(
      `SELECT seats.id AS "seatId", section, row, number,
              CASE
                WHEN seats.hold_id IS NULL THEN 'free'
                WHEN holds.status = 'confirmed' THEN 'booked'
                WHEN holds.status = 'active' AND holds.user_id = $2 THEN 'mine'
                ELSE 'held'
              END AS status
       FROM seats LEFT JOIN holds ON holds.id = seats.hold_id
       WHERE seats.event_id = $1
       ORDER BY section, row, number`,
      [eventId, userId],
    );
    if (rows.length === 0) throw new AppError(404, 'EVENT_NOT_FOUND', 'This event does not exist');
    return rows;
  }
}
