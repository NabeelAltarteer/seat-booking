import { CanActivate, ExecutionContext, Inject, Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';
import type { Redis } from 'ioredis';
import { AppError } from '../common/app-error.js';
import { readUserId } from '../common/user.guard.js';
import { REDIS } from '../db/db.module.js';
import { IdempotencyService } from '../idempotency/idempotency.service.js';
import { countHoldRequest } from './hold-rate-limiter.js';

/** R8: at most 10 hold requests per user per minute. Replays of an earlier request are free. */
@Injectable()
export class HoldRateLimitGuard implements CanActivate {
  private readonly logger = new Logger(HoldRateLimitGuard.name);

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly idempotency: IdempotencyService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const userId = readUserId(request);
    const isReplay = await this.idempotency.isKnownKey(userId, request.header('idempotency-key'));
    if (isReplay) return true;

    const waitSeconds = await this.count(userId);
    if (waitSeconds === 0) return true;
    throw new AppError(
      429,
      'RATE_LIMITED',
      `Too many hold requests. Try again in ${waitSeconds} seconds`,
      {},
      { 'Retry-After': String(waitSeconds) },
    );
  }

  /** Without Redis we cannot count, so we refuse instead of dropping the limit. */
  private async count(userId: string): Promise<number> {
    try {
      return await countHoldRequest(this.redis, userId);
    } catch (error) {
      this.logger.error(error);
      throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Please try again in a moment');
    }
  }
}
