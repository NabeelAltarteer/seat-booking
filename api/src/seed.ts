import type pg from 'pg';
import { parseEnv } from './common/env.js';
import { createPool } from './db/pool.js';

/** Creates the event with 500 free seats. Running it again changes nothing. */
async function seed(pool: pg.Pool): Promise<void> {
  await pool.query(
    `INSERT INTO events (id, name, starts_at, timezone)
     VALUES ('summer-concert', 'Summer Concert',
             timestamp '2027-06-20 20:00' AT TIME ZONE 'Asia/Amman', 'Asia/Amman')
     ON CONFLICT DO NOTHING`,
  );
  await pool.query(
    `INSERT INTO seats (event_id, id, section, row, number)
     SELECT 'summer-concert', concat_ws('-', section, row, number), section, row, number
     FROM unnest(ARRAY['A', 'B', 'C', 'D', 'E']) AS section,
          generate_series(1, 10) AS row,
          generate_series(1, 10) AS number
     ON CONFLICT DO NOTHING`,
  );
}

const pool = createPool(parseEnv().DATABASE_URL, 1);
await seed(pool);
await pool.end();
console.log('Seed done');
