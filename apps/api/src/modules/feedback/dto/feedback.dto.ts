import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ServiceRecoveryStatus } from '../../../generated/prisma/enums.js';

export class SubmitCustomerFeedbackDto {
  @ApiPropertyOptional({
    description: 'Optional client idempotency key to prevent duplicate submissions',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @ApiProperty({ minimum: 1, maximum: 5, example: 5 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 5, example: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  foodRating?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 5, example: 4 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  serviceRating?: number;

  @ApiPropertyOptional({ example: 'Great biryani and warm hospitality!' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;

  @ApiPropertyOptional({ example: 'Aarav' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  customerName?: string;

  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'customerPhone must be a valid E.164 or 8-15 digit phone number',
  })
  customerPhone?: string;
}

export class ListFeedbackQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ enum: ServiceRecoveryStatus })
  @IsOptional()
  @IsEnum(ServiceRecoveryStatus)
  recoveryStatus?: ServiceRecoveryStatus;

  @ApiPropertyOptional({ minimum: 1, maximum: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  minRating?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  maxRating?: number;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}

export class UpdateFeedbackRecoveryDto {
  @ApiProperty({
    enum: [ServiceRecoveryStatus.IN_PROGRESS, ServiceRecoveryStatus.RESOLVED],
  })
  @IsEnum([ServiceRecoveryStatus.IN_PROGRESS, ServiceRecoveryStatus.RESOLVED])
  recoveryStatus!:
    | typeof ServiceRecoveryStatus.IN_PROGRESS
    | typeof ServiceRecoveryStatus.RESOLVED;

  @ApiPropertyOptional({
    example: 'Called guest, offered complimentary dessert vouchers',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  recoveryNotes?: string;

  @ApiPropertyOptional({
    description: 'Optional staff user ID assigned to handle recovery follow-up',
  })
  @IsOptional()
  @IsUUID()
  assignedToUserId?: string;
}
