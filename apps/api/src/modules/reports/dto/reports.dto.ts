import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  OrderStatus,
  PaymentMethod,
} from '../../../generated/prisma/enums.js';

export enum ReportGranularity {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
}

export class ReportsFilterQueryDto {
  @ApiPropertyOptional({ description: 'Filter by specific branch UUID' })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({
    description: 'Inclusive start date (YYYY-MM-DD in branch/restaurant timezone)',
    example: '2026-12-01',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'startDate must be YYYY-MM-DD',
  })
  startDate?: string;

  @ApiPropertyOptional({
    description: 'Inclusive end date (YYYY-MM-DD in branch/restaurant timezone)',
    example: '2026-12-18',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'endDate must be YYYY-MM-DD',
  })
  endDate?: string;

  @ApiPropertyOptional({ description: 'Filter item-level sales by menu category UUID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ enum: PaymentMethod })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  orderStatus?: OrderStatus;

  @ApiPropertyOptional({ enum: ReportGranularity, default: ReportGranularity.DAILY })
  @IsOptional()
  @IsEnum(ReportGranularity)
  granularity?: ReportGranularity;
}

export class RunDailySummaryDto {
  @ApiPropertyOptional({
    description: 'Optional YYYY-MM-DD override (defaults to branch local today)',
    example: '2026-12-18',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date must be YYYY-MM-DD',
  })
  date?: string;

  @ApiPropertyOptional({
    description: 'Force resend WhatsApp owner alert even if previously sent for this date',
    default: false,
  })
  @IsOptional()
  forceNotify?: boolean;
}
