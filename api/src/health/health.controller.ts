import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { Redis } from 'ioredis';
import type pg from 'pg';
import { Public } from '../common/user.guard.js';
import { DATABASE, REDIS } from '../db/db.module.js';

export class HealthDto {
  @ApiProperty({ description: 'PostgreSQL connection', enum: ['up', 'down'] })
  database!: 'up' | 'down';
  @ApiProperty({ description: 'Redis connection', enum: ['up', 'down'] })
  redis!: 'up' | 'down';
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DATABASE) private readonly pool: pg.Pool,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Status of the database and Redis connections' })
  @ApiResponse({ status: 200, type: HealthDto })
  @ApiResponse({ status: 503, type: HealthDto, description: 'One of them is down' })
  async getHealth(@Res({ passthrough: true }) response: Response): Promise<HealthDto> {
    const [database, redis] = await Promise.all([
      status(this.pool.query('SELECT 1')),
      status(this.redis.ping()),
    ]);
    if (database === 'down' || redis === 'down') response.status(503);
    return { database, redis };
  }
}

function status(check: Promise<unknown>): Promise<'up' | 'down'> {
  return check.then(
    () => 'up',
    () => 'down',
  );
}
