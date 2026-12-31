// A real worker process for T3 that dies right after its Nth database write.
// The process stops at once: no rollback, no clean-up, like a power cut.
import pg from 'pg';
import { createPool } from '../src/db/pool.js';
import { releaseNextHold } from '../src/release/release-hold.js';

const crashAfterWrite = Number(process.env.CRASH_AFTER_WRITE);
let writes = 0;

const query = pg.Client.prototype.query as (...args: unknown[]) => unknown;
pg.Client.prototype.query = async function (this: pg.Client, ...args: unknown[]) {
  const result = await query.apply(this, args);
  if (/^\s*(INSERT|UPDATE)/.test(String(args[0])) && ++writes === crashAfterWrite) {
    process.kill(process.pid, 'SIGKILL');
    await new Promise(() => undefined); // never continue
  }
  return result;
} as typeof pg.Client.prototype.query;

const pool = createPool(process.env.DATABASE_URL!, 1);
await releaseNextHold(pool);
await pool.end();
console.log(`finished after ${writes} writes`); // there was no Nth write
