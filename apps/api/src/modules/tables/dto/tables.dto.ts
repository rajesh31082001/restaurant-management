import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  TableSessionStatus,
  TableStatus,
  WaiterCallStatus,
} from '../../../generated/prisma/enums.js';

export class CreateTableDto {
  @ApiProperty({ example: 'T-01', maxLength: 30 })
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  tableNumber: string;

  @ApiPropertyOptional({ example: 'Window Corner', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  label?: string;

  @ApiPropertyOptional({ example: 4, default: 4, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  capacity?: number;

  @ApiPropertyOptional({ example: 'Main Dining Hall', maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  floorArea?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    default: true,
    description: 'Automatically generate an initial QR token for the table',
  })
  @IsOptional()
  @IsBoolean()
  generateQr?: boolean;
}

export class UpdateTableDto {
  @ApiPropertyOptional({ example: 'T-01A', maxLength: 30 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  tableNumber?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  label?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  capacity?: number;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  floorArea?: string;

  @ApiPropertyOptional({ enum: TableStatus })
  @IsOptional()
  @IsEnum(TableStatus)
  status?: TableStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListTablesQueryDto {
  @ApiPropertyOptional({ enum: TableStatus })
  @IsOptional()
  @IsEnum(TableStatus)
  status?: TableStatus;
}

export class RegenerateQrDto {
  @ApiPropertyOptional({
    description: 'Optional ISO-8601 expiration timestamp for temporary QR tokens',
  })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

export class ToggleQrStatusDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  isActive: boolean;
}

export class QrDownloadQueryDto {
  @ApiPropertyOptional({ enum: ['png', 'svg'], default: 'png' })
  @IsOptional()
  @IsIn(['png', 'svg'])
  format?: 'png' | 'svg' = 'png';
}

export class OpenTableSessionDto {
  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  guestCount?: number;

  @ApiPropertyOptional({ example: '+919876543210', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  customerPhone?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  assignedWaiterId?: string;
}

export class PublicOpenSessionDto {
  @ApiPropertyOptional({ example: 2, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  guestCount?: number;

  @ApiPropertyOptional({ example: '+919876543210', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  customerPhone?: string;
}

export class CloseTableSessionDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({
    description:
      'Force close even with unsettled/unfinished orders (requires billing:manage authorization)',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  force?: boolean;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  forceReason?: string;
}

export class AssignWaiterDto {
  @ApiPropertyOptional({
    nullable: true,
    format: 'uuid',
    description: 'User ID of an active branch waiter/manager, or null to unassign',
  })
  @ValidateIf((o: AssignWaiterDto) => o.assignedWaiterId !== null)
  @IsOptional()
  @IsUUID()
  assignedWaiterId?: string | null;
}

export class StaffRequestBillDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ListWaiterCallsQueryDto {
  @ApiPropertyOptional({ enum: WaiterCallStatus })
  @IsOptional()
  @IsEnum(WaiterCallStatus)
  status?: WaiterCallStatus;

  @ApiPropertyOptional({
    description: 'When true, returns only OPEN and ACKNOWLEDGED calls',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  activeOnly?: boolean;
}

export class ListTableSessionsQueryDto {
  @ApiPropertyOptional({ enum: TableSessionStatus })
  @IsOptional()
  @IsEnum(TableSessionStatus)
  status?: TableSessionStatus;

  @ApiPropertyOptional({
    description: 'When true, returns only OPEN and BILL_REQUESTED sessions',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  activeOnly?: boolean;
}
