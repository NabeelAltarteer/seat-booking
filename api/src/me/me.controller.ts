import { Controller, Get } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserId } from '../common/user.guard.js';
import { MeDto } from './me.dto.js';
import { MeService } from './me.service.js';

@ApiTags('me')
@ApiHeader({ name: 'X-User-Id', required: true })
@Controller('me')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  @ApiOperation({ summary: 'Active hold, bookings and waitlist entries of this user' })
  @ApiResponse({ status: 200, type: MeDto })
  getMe(@UserId() userId: string): Promise<MeDto> {
    return this.me.getMe(userId);
  }
}
