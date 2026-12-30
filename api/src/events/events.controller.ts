import { Controller, Get, Param } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserId } from '../common/user.guard.js';
import { EventDto, SeatDto } from './events.dto.js';
import { EventsService } from './events.service.js';

@ApiTags('events')
@ApiHeader({ name: 'X-User-Id', required: true })
@Controller('events/:eventId')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @ApiOperation({ summary: 'Get the event' })
  @ApiResponse({ status: 200, type: EventDto })
  getEvent(@Param('eventId') eventId: string): Promise<EventDto> {
    return this.events.getEvent(eventId);
  }

  @Get('seats')
  @ApiOperation({ summary: 'Get all seats with their status for this user' })
  @ApiResponse({ status: 200, type: [SeatDto] })
  getSeats(@Param('eventId') eventId: string, @UserId() userId: string): Promise<SeatDto[]> {
    return this.events.getSeats(eventId, userId);
  }
}
