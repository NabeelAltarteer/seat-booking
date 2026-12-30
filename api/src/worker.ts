import { setTimeout as sleep } from 'node:timers/promises';
import { parseEnv } from './common/env.js';
import { createPool } from './db/pool.js';
import { releaseNextHold } from './release/release-hold.js';

const POLL_INTERVAL_MS = 500;

const pool = createPool(parseEnv().DATABASE_URL, 2);
let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => (stopping = true));

console.log('Worker started');
while (!stopping) {
  try {
    const didWork = await releaseNextHold(pool);
    if (!didWork) await sleep(POLL_INTERVAL_MS);
  } catch (error) {
    // Nothing is lost: the transaction rolled back, so the work is still there to find.
    console.error('Release failed, trying again:', error);
    await sleep(POLL_INTERVAL_MS);
  }
}
await pool.end();
console.log('Worker stopped');
