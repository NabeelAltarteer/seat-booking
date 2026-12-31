import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Max, Min } from 'class-validator';

export class JoinWaitlistDto {
  @ApiProperty({ description: 'Section', example: 'B' })
  @IsString()
  section!: string;
  @ApiProperty({ description: 'Number of seats, 1 to 6', example: 2 })
  @IsInt()
  @Min(1)
  @Max(6)
  count!: number;
}

export class WaitlistEntryDto {
  @ApiProperty({ description: 'Entry id', format: 'uuid' })
  entryId!: string;
  @ApiProperty({ description: 'Section', example: 'B' })
  section!: string;
  @ApiProperty({ description: 'Number of seats', example: 2 })
  count!: number;
  @ApiProperty({ description: 'Entry status', enum: ['waiting', 'offered'] })
  status!: 'waiting' | 'offered';
  @ApiProperty({
    description: 'Place in the queue of the section, null once offered',
    type: Number,
    example: 1,
    nullable: true,
  })
  position!: number | null;
}
