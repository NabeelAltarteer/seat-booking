import { ApiProperty } from '@nestjs/swagger';

export class EventDto {
  @ApiProperty({ description: 'Event id', example: 'summer-concert' })
  id!: string;
  @ApiProperty({ description: 'Event name', example: 'Summer Concert' })
  name!: string;
  @ApiProperty({ description: 'Start time in UTC', example: '2027-06-20T17:00:00.000Z' })
  startsAt!: Date;
  @ApiProperty({ description: 'IANA timezone of the venue', example: 'Asia/Amman' })
  timezone!: string;
  @ApiProperty({ description: 'Section names', example: ['A', 'B', 'C', 'D', 'E'] })
  sections!: string[];
}

export type SeatStatus = 'free' | 'held' | 'booked' | 'mine';

export class SeatDto {
  @ApiProperty({ description: 'Section, row and number', example: 'B-4-7' })
  seatId!: string;
  @ApiProperty({ description: 'Section', example: 'B' })
  section!: string;
  @ApiProperty({ description: 'Row in the section', example: 4 })
  row!: number;
  @ApiProperty({ description: 'Seat in the row', example: 7 })
  number!: number;
  @ApiProperty({ description: 'Status for this user', enum: ['free', 'held', 'booked', 'mine'] })
  status!: SeatStatus;
}
