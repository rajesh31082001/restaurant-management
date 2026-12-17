import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsIanaTimeZone } from '../../../common/validators/is-timezone.validator.js';
import { GstType } from '../../../generated/prisma/enums.js';

export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,48}$/;

export class CreateRestaurantDto {
  @ApiProperty({ example: 'Spice Garden Kitchen', maxLength: 150 })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ example: 'Spice Garden Hospitality Pvt Ltd', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string;

  @ApiPropertyOptional({ example: 'spice-garden-kitchen', maxLength: 100 })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must be lowercase alphanumeric with hyphens',
  })
  @MaxLength(100)
  slug?: string;

  @ApiPropertyOptional({ example: 'contact@spicegarden.in' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({ example: '+919876543210', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ example: '19AABCU9603R1ZM', maxLength: 15 })
  @IsOptional()
  @IsString()
  @Matches(GSTIN_REGEX, {
    message: 'gstin must be a valid 15-character Indian GSTIN',
  })
  gstin?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/logos/spice.png' })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  logoUrl?: string;

  @ApiPropertyOptional({ example: 'Kolkata Flagship', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  branchName?: string;

  @ApiPropertyOptional({ example: 'KOL01', maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  branchCode?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata' })
  @IsOptional()
  @IsIanaTimeZone()
  timezone?: string;
}

export class UpdateRestaurantSettingsDto {
  @ApiPropertyOptional({ example: 'INR' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a 3-letter ISO code' })
  currency?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata' })
  @IsOptional()
  @IsIanaTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ example: 'en-IN' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  locale?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  taxInclusivePrices?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowOnlineOrders?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowCashPayments?: boolean;

  @ApiPropertyOptional({ example: 'spicegarden@okaxis', maxLength: 120 })
  @IsOptional()
  @IsString()
  @Matches(UPI_VPA_REGEX, {
    message: 'upiVpa must be a valid UPI ID (e.g. restaurant@bank)',
  })
  upiVpa?: string;

  @ApiPropertyOptional({ example: 'Spice Garden Kitchen', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  upiPayeeName?: string;

  @ApiPropertyOptional({ example: 'INV', maxLength: 20 })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z0-9-]{2,20}$/, {
    message: 'invoicePrefix must be 2-20 uppercase alphanumeric or hyphen characters',
  })
  invoicePrefix?: string;

  @ApiPropertyOptional({ enum: GstType })
  @IsOptional()
  @IsEnum(GstType)
  defaultGstType?: GstType;
}

export class UpdateRestaurantDto {
  @ApiPropertyOptional({ example: 'Spice Garden Kitchen', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ example: 'Spice Garden Hospitality Pvt Ltd', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string;

  @ApiPropertyOptional({ example: 'contact@spicegarden.in' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({ example: '+919876543210', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ example: '19AABCU9603R1ZM', maxLength: 15 })
  @IsOptional()
  @IsString()
  @Matches(GSTIN_REGEX, {
    message: 'gstin must be a valid 15-character Indian GSTIN',
  })
  gstin?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/logos/spice.png' })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  logoUrl?: string;

  @ApiPropertyOptional({ type: UpdateRestaurantSettingsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateRestaurantSettingsDto)
  settings?: UpdateRestaurantSettingsDto;
}
