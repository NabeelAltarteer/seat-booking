import type pg from 'pg';

/**
 * Creates an event with 500 free seats: sections A to E, 10 rows, 10 seats per row.
 * Running it again for the same id changes nothing. Used by the seed, the tests and
 * the load script.
 */
export async function createEvent(pool: pg.Pool, id: string, name: string): Promise<void> {
  await pool.query(
    `INSERT INTO events (id, name, starts_at, timezone)
     VALUES ($1, $2, timestamp '2027-06-20 20:00' AT TIME ZONE 'Asia/Amman', 'Asia/Amman')
     ON CONFLICT DO NOTHING`,
    [id, name],
  );
  await pool.query(
    `INSERT INTO seats (event_id, id, section, row, number)
     SELECT $1, concat_ws('-', section, row, number), section, row, number
     FROM unnest(ARRAY['A', 'B', 'C', 'D', 'E']) AS section,
          generate_series(1, 10) AS row,
          generate_series(1, 10) AS number
     ON CONFLICT DO NOTHING`,
    [id],
  );
}
