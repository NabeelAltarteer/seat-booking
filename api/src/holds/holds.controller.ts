import {
  Body,
  Controller,
  Delete,
  Headers,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserId } from '../common/user.guard.js';
import { BookingDto, CreateHoldDto, HoldDto } from './holds.dto.js';
import { HoldsService } from './holds.service.js';
import { IdempotencyService } from '../idempotency/idempotency.service.js';
import { HoldRateLimitGuard } from '../rate-limit/hold-rate-limit.guard.js';

@ApiTags('holds')
@ApiHeader({ name: 'X-User-Id', required: true })
@Controller()
export class HoldsController {
  constructor(
    private readonly holds: HoldsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Post('events/:eventId/holds')
  @UseGuards(HoldRateLimitGuard)
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({ summary: 'Hold 1 to 6 seats for 10 minutes' })
  @ApiResponse({ status: 201, type: HoldDto })
  @ApiResponse({ status: 400, description: 'INVALID_REQUEST' })
  @ApiResponse({ status: 409, description: 'SEAT_UNAVAILABLE or ACTIVE_HOLD_EXISTS' })
  @ApiResponse({ status: 422, description: 'IDEMPOTENCY_KEY_REUSED' })
  @ApiResponse({ status: 429, description: 'RATE_LIMITED, with a Retry-After header' })
  create(
    @Param('eventId') eventId: string,
    @UserId() userId: string,
    @Body() body: CreateHoldDto,
    @Headers('idempotency-key') key?: string,
  ): Promise<HoldDto> {
    const request = ['POST', 'holds', eventId, body.seatIds];
    return this.idempotency.run({ userId, key, request }, (tx) =>
      this.holds.create(tx, eventId, userId, body.seatIds),
    );
  }

  @Post('holds/:holdId/confirm')
  @HttpCode(200)
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({ summary: 'Turn the hold into a booking' })
  @ApiResponse({ status: 200, type: BookingDto })
  @ApiResponse({ status: 404, description: 'HOLD_NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'HOLD_EXPIRED or HOLD_NOT_ACTIVE' })
  @ApiResponse({ status: 422, description: 'IDEMPOTENCY_KEY_REUSED' })
  confirm(
    @Param('holdId') holdId: string,
    @UserId() userId: string,
    @Headers('idempotency-key') key?: string,
  ): Promise<BookingDto> {
    const request = ['POST', 'confirm', holdId];
    return this.idempotency.run({ userId, key, request }, (tx) =>
      this.holds.confirm(tx, holdId, userId),
    );
  }

  @Delete('holds/:holdId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Cancel the hold and release its seats' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 404, description: 'HOLD_NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'HOLD_NOT_ACTIVE' })
  cancel(@Param('holdId') holdId: string, @UserId() userId: string): Promise<void> {
    return this.holds.cancel(holdId, userId);
  }
}
