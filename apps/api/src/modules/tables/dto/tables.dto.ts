import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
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
} from 'class-validator';
import {
  TableSessionStatus,
  TableStatus,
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
}

export class ListTableSessionsQueryDto {
  @ApiPropertyOptional({ enum: TableSessionStatus })
  @IsOptional()
  @IsEnum(TableSessionStatus)
  status?: TableSessionStatus;
}
