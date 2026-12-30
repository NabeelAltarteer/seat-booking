import { ApiProperty } from '@nestjs/swagger';
import { BookingDto } from '../holds/holds.dto.js';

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

export class MyWaitlistEntryDto {
  @ApiProperty({ description: 'Entry id', format: 'uuid' })
  entryId!: string;
  @ApiProperty({ description: 'Section', example: 'B' })
  section!: string;
  @ApiProperty({ description: 'Number of seats', example: 2 })
  count!: number;
  @ApiProperty({ description: 'Entry status', enum: ['waiting', 'offered'] })
  status!: 'waiting' | 'offered';
  @ApiProperty({ description: 'Place in the queue, null once offered', example: 1, nullable: true })
  position!: number | null;
}

export class MeDto {
  @ApiProperty({ type: ActiveHoldDto, nullable: true, description: 'Active hold or offer' })
  activeHold!: ActiveHoldDto | null;
  @ApiProperty({ type: [BookingDto], description: 'Confirmed bookings' })
  bookings!: BookingDto[];
  @ApiProperty({ type: [MyWaitlistEntryDto], description: 'Waiting and offered entries' })
  waitlist!: MyWaitlistEntryDto[];
  @ApiProperty({ description: 'Database time, for a correct countdown on any device' })
  serverTime!: Date;
}
