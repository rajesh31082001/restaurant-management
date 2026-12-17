import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { GstType, InvoiceStatus } from '../../../generated/prisma/enums.js';
import { GSTIN_REGEX } from '../../restaurants/dto/restaurants.dto.js';

export class CreateTaxRateDto {
  @ApiProperty({ example: 'GST 5% Restaurant Service', maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 5, minimum: 0, maximum: 50 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(50)
  ratePercent: number;

  @ApiPropertyOptional({ enum: GstType, default: GstType.CGST_SGST })
  @IsOptional()
  @IsEnum(GstType)
  gstType?: GstType = GstType.CGST_SGST;

  @ApiPropertyOptional({ example: '996331', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  hsnSacCode?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateTaxRateDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(50)
  ratePercent?: number;

  @ApiPropertyOptional({ enum: GstType })
  @IsOptional()
  @IsEnum(GstType)
  gstType?: GstType;

  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  hsnSacCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateSessionInvoiceDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Optional explicit TaxRate ID (defaults to active branch/restaurant default tax rate)',
  })
  @IsOptional()
  @IsUUID()
  taxRateId?: string;

  @ApiPropertyOptional({ enum: GstType })
  @IsOptional()
  @IsEnum(GstType)
  gstType?: GstType;

  @ApiPropertyOptional({ example: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional({ example: '19AABCU9603R1ZM' })
  @IsOptional()
  @IsString()
  @Matches(GSTIN_REGEX, {
    message: 'customerGstin must be a valid 15-character Indian GSTIN',
  })
  customerGstin?: string;

  @ApiPropertyOptional({ example: 'West Bengal', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  placeOfSupply?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ListInvoicesQueryDto {
  @ApiPropertyOptional({ enum: InvoiceStatus })
  @IsOptional()
  @IsEnum(InvoiceStatus)
  status?: InvoiceStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tableSessionId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  openOnly?: boolean;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class VoidInvoiceDto {
  @ApiProperty({ minLength: 3, maxLength: 300 })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}
