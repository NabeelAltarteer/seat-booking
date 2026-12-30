import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type pg from 'pg';
import type { Env } from '../common/env.js';
import { createPool } from './pool.js';

export const DATABASE = Symbol('DATABASE');
export const REDIS = Symbol('REDIS');

/** The PostgreSQL pool and the Redis client, shared by the whole API process. */
@Global()
@Module({
  providers: [
    {
      provide: DATABASE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => createPool(config.get('DATABASE_URL')),
    },
    {
      provide: REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        // Fail quickly when Redis is down instead of queueing commands.
        const redis = new Redis(config.get('REDIS_URL'), {
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
        });
        redis.on('error', (error) => console.error('Redis:', error.message));
        return redis;
      },
    },
  ],
  exports: [DATABASE, REDIS],
})
export class DbModule implements OnApplicationShutdown {
  constructor(
    @Inject(DATABASE) private readonly pool: pg.Pool,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    this.redis.disconnect();
    await this.pool.end();
  }
}
