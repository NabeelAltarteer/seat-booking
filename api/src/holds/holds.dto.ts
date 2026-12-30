import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsString } from 'class-validator';

export class CreateHoldDto {
  @ApiProperty({ description: '1 to 6 different seat ids', example: ['B-4-7', 'B-4-8'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @ArrayUnique()
  @IsString({ each: true })
  seatIds!: string[];
}

export class HoldDto {
  @ApiProperty({ description: 'Hold id', format: 'uuid' })
  holdId!: string;
  @ApiProperty({ description: 'Held seats', example: ['B-4-7', 'B-4-8'] })
  seatIds!: string[];
  @ApiProperty({ description: 'A new hold is always active', example: 'active' })
  status!: 'active';
  @ApiProperty({ description: 'Expiry time in UTC', example: '2027-06-01T10:10:00.000Z' })
  expiresAt!: Date;
}

export class BookingDto {
  @ApiProperty({ description: 'Booking id', format: 'uuid' })
  bookingId!: string;
  @ApiProperty({ description: 'Booked seats', example: ['B-4-7', 'B-4-8'] })
  seatIds!: string[];
}
