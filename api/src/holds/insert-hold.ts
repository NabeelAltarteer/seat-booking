import type pg from 'pg';

interface NewHold {
  eventId: string;
  userId: string;
  seatIds: string[];
  fromWaitlist: boolean;
}

/**
 * Creates a 10-minute hold and gives it the seats. The caller has already locked the
 * seats and checked that they are free. Returns null when the user has an active hold (R2).
 */
export async function insertHold(
  tx: pg.PoolClient,
  { eventId, userId, seatIds, fromWaitlist }: NewHold,
): Promise<{ id: string; expiresAt: Date } | null> {
  const { rows } = await tx.query<{ id: string; expiresAt: Date }>(
    // R4: exactly 10 minutes, on the database clock.
    `INSERT INTO holds (event_id, user_id, from_waitlist, status, created_at, expires_at)
     SELECT $1, $2, $3, 'active', t, t + interval '10 minutes' FROM clock_timestamp() AS t
     ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
     RETURNING id, expires_at AS "expiresAt"`,
    [eventId, userId, fromWaitlist],
  );
  const hold = rows[0];
  if (!hold) return null;

  await tx.query('UPDATE seats SET hold_id = $1 WHERE event_id = $2 AND id = ANY($3)', [
    hold.id,
    eventId,
    seatIds,
  ]);
  await tx.query(
    'INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $1, $2, unnest($3::text[])',
    [hold.id, eventId, seatIds],
  );
  return hold;
}
