import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { AppError, invalidRequest, type ErrorBody } from '../common/app-error.js';
import { DATABASE } from '../db/db.module.js';
import { inTransaction } from '../db/pool.js';

interface IdempotentRequest {
  userId: string;
  key: string | undefined;
  /** What makes two requests the same: the method, the path and the body. */
  request: unknown[];
}

/** errorStatus is null when the request succeeded. The success status is fixed per route. */
interface Outcome {
  errorStatus: number | null;
  body: unknown;
}

type Work<T> = (tx: pg.PoolClient) => Promise<T>;

/** R9: the same key from the same user within 24 hours returns the first response again. */
@Injectable()
export class IdempotencyService {
  constructor(@Inject(DATABASE) private readonly pool: pg.Pool) {}

  /**
   * Runs the work in one transaction and saves its response in that same transaction, so
   * there is never a hold without its saved response, or the other way round.
   */
  async run<T>({ userId, key, request }: IdempotentRequest, work: Work<T>): Promise<T> {
    if (!key) return inTransaction(this.pool, work);
    if (key.length > 255) throw invalidRequest('The Idempotency-Key is too long');
    const hash = createHash('sha256').update(JSON.stringify(request)).digest('hex');

    const outcome = await inTransaction(this.pool, async (tx) => {
      const isFirst = await claimKey(tx, userId, key, hash);
      if (!isFirst) return readOutcome(tx, userId, key, hash);

      const first = await runAndCatch(tx, work);
      await tx.query(
        `UPDATE idempotency_keys SET error_status = $3, response = $4
         WHERE user_id = $1 AND key = $2`,
        [userId, key, first.errorStatus, JSON.stringify(first.body)],
      );
      return first;
    });

    // Thrown only now, after the commit. Inside the transaction it would undo the saved response.
    if (outcome.errorStatus !== null) {
      throw AppError.fromBody(outcome.errorStatus, outcome.body as ErrorBody);
    }
    return outcome.body as T;
  }

  /** True when this key was used before, so the request will not do any work. */
  async isKnownKey(userId: string, key: string | undefined): Promise<boolean> {
    if (!key) return false;
    const { rowCount } = await this.pool.query(
      `SELECT 1 FROM idempotency_keys
       WHERE user_id = $1 AND key = $2 AND created_at > clock_timestamp() - interval '24 hours'`,
      [userId, key],
    );
    return rowCount !== 0;
  }
}

/**
 * True when this request is the first with this key. If the first one is still running, the
 * INSERT waits until it has finished. A key older than 24 hours is taken over.
 */
async function claimKey(tx: pg.PoolClient, userId: string, key: string, hash: string) {
  const { rowCount } = await tx.query(
    `INSERT INTO idempotency_keys (user_id, key, request_hash) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, key) DO UPDATE
       SET request_hash = excluded.request_hash, created_at = excluded.created_at
       WHERE idempotency_keys.created_at <= clock_timestamp() - interval '24 hours'`,
    [userId, key, hash],
  );
  return rowCount === 1;
}

async function readOutcome(
  tx: pg.PoolClient,
  userId: string,
  key: string,
  hash: string,
): Promise<Outcome> {
  const { rows } = await tx.query<Outcome & { requestHash: string }>(
    `SELECT request_hash AS "requestHash", error_status AS "errorStatus", response AS body
     FROM idempotency_keys WHERE user_id = $1 AND key = $2`,
    [userId, key],
  );
  const saved = rows[0]!;
  if (saved.requestHash !== hash) {
    throw new AppError(
      422,
      'IDEMPOTENCY_KEY_REUSED',
      'This Idempotency-Key was already used for a different request',
    );
  }
  return saved;
}

/**
 * An error such as SEAT_UNAVAILABLE is also a response to save. The savepoint undoes the work
 * but keeps the claimed key. Unexpected errors go through and undo everything, so the client
 * can try again with the same key.
 */
async function runAndCatch<T>(tx: pg.PoolClient, work: Work<T>): Promise<Outcome> {
  await tx.query('SAVEPOINT before_work');
  try {
    return { errorStatus: null, body: await work(tx) };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    await tx.query('ROLLBACK TO SAVEPOINT before_work');
    return { errorStatus: error.getStatus(), body: error.body };
  }
}
