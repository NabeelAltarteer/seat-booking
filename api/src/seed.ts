import { parseEnv } from './common/env.js';
import { createEvent } from './db/create-event.js';
import { createPool } from './db/pool.js';

const pool = createPool(parseEnv().DATABASE_URL, 1);
await createEvent(pool, 'summer-concert', 'Summer Concert');
await pool.end();
console.log('Seed done');
