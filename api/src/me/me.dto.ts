import { ApiProperty } from '@nestjs/swagger';
import { BookingDto } from '../holds/holds.dto.js';
import { WaitlistEntryDto } from '../waitlist/waitlist.dto.js';

export class ActiveHoldDto {
  @ApiProperty({ description: 'Hold id', format: 'uuid' })
  holdId!: string;
  @ApiProperty({ description: 'Held seats', example: ['B-4-7'] })
  seatIds!: string[];
  @ApiProperty({ description: 'Expiry time in UTC', example: '2027-06-01T10:10:00.000Z' })
  expiresAt!: Date;
  @ApiProperty({ description: 'True when a worker offered these seats', example: false })
  fromWaitlist!: boolean;
}

export class MeDto {
  @ApiProperty({ type: ActiveHoldDto, nullable: true, description: 'Active hold or offer' })
  activeHold!: ActiveHoldDto | null;
  @ApiProperty({ type: [BookingDto], description: 'Confirmed bookings' })
  bookings!: BookingDto[];
  @ApiProperty({ type: [WaitlistEntryDto], description: 'Waiting and offered entries' })
  waitlist!: WaitlistEntryDto[];
  @ApiProperty({ description: 'Database time, for a correct countdown on any device' })
  serverTime!: Date;
}
