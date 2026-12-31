import { Module } from '@nestjs/common';
import { IdempotencyModule } from '../idempotency/idempotency.module.js';
import { HoldsController } from './holds.controller.js';
import { HoldsService } from './holds.service.js';

@Module({
  imports: [IdempotencyModule],
  controllers: [HoldsController],
  providers: [HoldsService],
})
export class HoldsModule {}
