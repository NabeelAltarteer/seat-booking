import pg from 'pg';

export function createPool(connectionString: string, max = 20): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    max,
    // If a process freezes in the middle of a transaction, PostgreSQL ends it and frees its locks.
    idle_in_transaction_session_timeout: 10_000,
  });
  // Without a listener, a lost idle connection would stop the process.
  pool.on('error', (error) => console.error('PostgreSQL:', error.message));
  return pool;
}

/** Runs the work in one transaction: all of it is saved, or none of it. */
export async function inTransaction<T>(
  pool: pg.Pool,
  work: (tx: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const tx = await pool.connect();
  let broken: Error | undefined;
  try {
    await tx.query('BEGIN');
    const result = await work(tx);
    await tx.query('COMMIT');
    return result;
  } catch (error) {
    await tx.query('ROLLBACK').catch((rollbackError: Error) => (broken = rollbackError));
    throw error;
  } finally {
    tx.release(broken); // a connection that cannot roll back is thrown away
  }
}
