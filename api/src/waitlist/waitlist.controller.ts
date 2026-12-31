import { Body, Controller, Delete, HttpCode, Param, Post } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserId } from '../common/user.guard.js';
import { JoinWaitlistDto, WaitlistEntryDto } from './waitlist.dto.js';
import { WaitlistService } from './waitlist.service.js';

@ApiTags('waitlist')
@ApiHeader({ name: 'X-User-Id', required: true })
@Controller()
export class WaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Post('events/:eventId/waitlist')
  @ApiOperation({ summary: 'Wait for seats in one section' })
  @ApiResponse({ status: 201, type: WaitlistEntryDto })
  @ApiResponse({ status: 400, description: 'INVALID_REQUEST' })
  @ApiResponse({ status: 409, description: 'ALREADY_ON_WAITLIST' })
  join(
    @Param('eventId') eventId: string,
    @UserId() userId: string,
    @Body() body: JoinWaitlistDto,
  ): Promise<WaitlistEntryDto> {
    return this.waitlist.join(eventId, userId, body.section, body.count);
  }

  @Delete('waitlist/:entryId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Leave the waitlist' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 404, description: 'WAITLIST_ENTRY_NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'ALREADY_OFFERED' })
  leave(@Param('entryId') entryId: string, @UserId() userId: string): Promise<void> {
    return this.waitlist.leave(entryId, userId);
  }
}
