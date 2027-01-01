import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type pg from 'pg';
import { AppError, invalidRequest } from '../common/app-error.js';
import { DATABASE } from '../db/db.module.js';
import type { WaitlistEntryDto } from './waitlist.dto.js';

const ENTRY_COLUMNS = `
  id AS "entryId", section, count, status,
  CASE WHEN status = 'waiting' THEN (
    SELECT count(*)::int FROM waitlist_entries AS ahead
    WHERE ahead.event_id = entry.event_id AND ahead.section = entry.section
      AND ahead.status = 'waiting' AND ahead.seq <= entry.seq
  ) END AS position`;

@Injectable()
export class WaitlistService {
  constructor(@Inject(DATABASE) private readonly pool: pg.Pool) {}

  async join(
    eventId: string,
    userId: string,
    section: string,
    count: number,
  ): Promise<WaitlistEntryDto> {
    await this.checkSection(eventId, section);

    // The unique index allows one waiting entry per user and section.
    const inserted = await this.pool.query<{ id: string }>(
      `INSERT INTO waitlist_entries (event_id, user_id, section, count) VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING RETURNING id`,
      [eventId, userId, section, count],
    );
    if (!inserted.rows[0]) {
      throw new AppError(
        409,
        'ALREADY_ON_WAITLIST',
        `You are already on the waitlist for section ${section}`,
      );
    }
    const { rows } = await this.pool.query<WaitlistEntryDto>(
      `SELECT ${ENTRY_COLUMNS} FROM waitlist_entries AS entry WHERE id = $1`,
      [inserted.rows[0].id],
    );
    return rows[0]!;
  }

  /** Leaving twice is fine. An entry with an offer cannot be left: cancel the hold instead. */
  async leave(entryId: string, userId: string): Promise<void> {
    const notFound = new AppError(404, 'WAITLIST_ENTRY_NOT_FOUND', 'This entry does not exist');
    if (!isUUID(entryId)) throw notFound;

    const { rowCount } = await this.pool.query(
      `UPDATE waitlist_entries SET status = 'cancelled'
       WHERE id = $1 AND user_id = $2 AND status <> 'offered'`,
      [entryId, userId],
    );
    if (rowCount === 1) return;

    const { rows } = await this.pool.query(
      'SELECT 1 FROM waitlist_entries WHERE id = $1 AND user_id = $2',
      [entryId, userId],
    );
    if (rows.length === 0) throw notFound;
    throw new AppError(
      409,
      'ALREADY_OFFERED',
      'You already have an offer. Cancel the hold instead',
    );
  }

  /** The waiting and offered entries of a user, for GET /me. */
  async listForUser(userId: string): Promise<WaitlistEntryDto[]> {
    const { rows } = await this.pool.query<WaitlistEntryDto>(
      `SELECT ${ENTRY_COLUMNS} FROM waitlist_entries AS entry
       WHERE user_id = $1 AND status <> 'cancelled' ORDER BY seq`,
      [userId],
    );
    return rows;
  }

  private async checkSection(eventId: string, section: string): Promise<void> {
    const { rows } = await this.pool.query<{ exists: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM seats WHERE event_id = $1 AND section = $2) AS exists
       FROM events WHERE id = $1`,
      [eventId, section],
    );
    if (!rows[0]) throw new AppError(404, 'EVENT_NOT_FOUND', 'This event does not exist');
    if (!rows[0].exists) throw invalidRequest('This section does not exist');
  }
}
