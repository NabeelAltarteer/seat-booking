import { Body, Controller, Delete, HttpCode, Param, Post } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserId } from '../common/user.guard.js';
import { BookingDto, CreateHoldDto, HoldDto } from './holds.dto.js';
import { HoldsService } from './holds.service.js';

@ApiTags('holds')
@ApiHeader({ name: 'X-User-Id', required: true })
@Controller()
export class HoldsController {
  constructor(private readonly holds: HoldsService) {}

  @Post('events/:eventId/holds')
  @ApiOperation({ summary: 'Hold 1 to 6 seats for 10 minutes' })
  @ApiResponse({ status: 201, type: HoldDto })
  @ApiResponse({ status: 400, description: 'INVALID_REQUEST' })
  @ApiResponse({ status: 409, description: 'SEAT_UNAVAILABLE or ACTIVE_HOLD_EXISTS' })
  create(
    @Param('eventId') eventId: string,
    @UserId() userId: string,
    @Body() body: CreateHoldDto,
  ): Promise<HoldDto> {
    return this.holds.create(eventId, userId, body.seatIds);
  }

  @Post('holds/:holdId/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Turn the hold into a booking' })
  @ApiResponse({ status: 200, type: BookingDto })
  @ApiResponse({ status: 404, description: 'HOLD_NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'HOLD_EXPIRED or HOLD_NOT_ACTIVE' })
  confirm(@Param('holdId') holdId: string, @UserId() userId: string): Promise<BookingDto> {
    return this.holds.confirm(holdId, userId);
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
