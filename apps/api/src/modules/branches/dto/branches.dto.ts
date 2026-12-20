import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsIanaTimeZone } from '../../../common/validators/is-timezone.validator.js';
import { BranchStatus } from '../../../generated/prisma/enums.js';
import {
  GSTIN_REGEX,
  UPI_VPA_REGEX,
} from '../../restaurants/dto/restaurants.dto.js';

const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export class OperatingHourInputDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = Sunday, 6 = Saturday' })
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek: number;

  @ApiProperty({ example: false })
  @IsBoolean()
  isClosed: boolean;

  @ApiPropertyOptional({ example: '09:00' })
  @ValidateIf((o: OperatingHourInputDto) => !o.isClosed)
  @IsString()
  @Matches(TIME_HH_MM_REGEX, { message: 'openTime must be in HH:mm format' })
  openTime?: string;

  @ApiPropertyOptional({ example: '23:00' })
  @ValidateIf((o: OperatingHourInputDto) => !o.isClosed)
  @IsString()
  @Matches(TIME_HH_MM_REGEX, { message: 'closeTime must be in HH:mm format' })
  closeTime?: string;
}

export class CreateBranchDto {
  @ApiProperty({ example: 'Park Street Flagship', maxLength: 150 })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name: string;

  @ApiProperty({ example: 'KOL-PARK', maxLength: 30 })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{2,30}$/, {
    message: 'code must be 2-30 alphanumeric, hyphen, or underscore characters',
  })
  code: string;

  @ApiPropertyOptional({ example: 'parkstreet@spicegarden.in' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({ example: '+919876543210', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ example: '42 Park Street', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine1?: string;

  @ApiPropertyOptional({ example: 'Ground Floor', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine2?: string;

  @ApiPropertyOptional({ example: 'Kolkata', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ example: 'West Bengal', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string;

  @ApiPropertyOptional({ example: '700016', maxLength: 15 })
  @IsOptional()
  @IsString()
  @MaxLength(15)
  postalCode?: string;

  @ApiPropertyOptional({ example: 'IN', default: 'IN' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{2}$/, { message: 'country must be a 2-letter ISO code' })
  country?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata', default: 'Asia/Kolkata' })
  @IsOptional()
  @IsIanaTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ example: '19AABCU9603R1ZM', maxLength: 15 })
  @IsOptional()
  @IsString()
  @Matches(GSTIN_REGEX, {
    message: 'gstin must be a valid 15-character Indian GSTIN',
  })
  gstin?: string;

  @ApiPropertyOptional({ example: 'spicegarden.kol@okaxis', maxLength: 120 })
  @IsOptional()
  @IsString()
  @Matches(UPI_VPA_REGEX, {
    message: 'upiVpa must be a valid UPI ID',
  })
  upiVpa?: string;

  @ApiPropertyOptional({ example: 'Spice Garden Kolkata', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  upiPayeeName?: string;

  @ApiPropertyOptional({
    example: 'https://g.page/r/CfExampleReview/review',
    maxLength: 500,
  })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  googleReviewUrl?: string;

  @ApiPropertyOptional({ example: 22.5726 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ example: 88.3639 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ example: 150, minimum: 20, maximum: 5000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(20)
  @Max(5000)
  dineInMaxDistanceMeters?: number;

  @ApiPropertyOptional({ example: 5, minimum: 0.2, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.2)
  @Max(200)
  deliveryMaxDistanceKm?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  allowDeliveryOrders?: boolean;

  @ApiPropertyOptional({ type: [OperatingHourInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => OperatingHourInputDto)
  operatingHours?: OperatingHourInputDto[];
}

export class UpdateBranchDto {
  @ApiPropertyOptional({ example: 'Park Street Flagship', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ example: 'KOL-PARK-2', maxLength: 30 })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{2,30}$/, {
    message: 'code must be 2-30 alphanumeric, hyphen, or underscore characters',
  })
  code?: string;

  @ApiPropertyOptional({ example: 'parkstreet@spicegarden.in' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({ example: '+919876543210', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ example: '42 Park Street', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine1?: string;

  @ApiPropertyOptional({ example: 'Ground Floor', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine2?: string;

  @ApiPropertyOptional({ example: 'Kolkata', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ example: 'West Bengal', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string;

  @ApiPropertyOptional({ example: '700016', maxLength: 15 })
  @IsOptional()
  @IsString()
  @MaxLength(15)
  postalCode?: string;

  @ApiPropertyOptional({ example: 'IN' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{2}$/, { message: 'country must be a 2-letter ISO code' })
  country?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata' })
  @IsOptional()
  @IsIanaTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ example: '19AABCU9603R1ZM', maxLength: 15 })
  @IsOptional()
  @IsString()
  @Matches(GSTIN_REGEX, {
    message: 'gstin must be a valid 15-character Indian GSTIN',
  })
  gstin?: string;

  @ApiPropertyOptional({ example: 'spicegarden.kol@okaxis', maxLength: 120 })
  @IsOptional()
  @IsString()
  @Matches(UPI_VPA_REGEX, {
    message: 'upiVpa must be a valid UPI ID',
  })
  upiVpa?: string;

  @ApiPropertyOptional({ example: 'Spice Garden Kolkata', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  upiPayeeName?: string;

  @ApiPropertyOptional({
    example: 'https://g.page/r/CfExampleReview/review',
    maxLength: 500,
  })
  @IsOptional()
  @ValidateIf((_o, val) => val !== '' && val !== null && val !== undefined)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  googleReviewUrl?: string | null;

  @ApiPropertyOptional({ example: 22.5726, nullable: true })
  @IsOptional()
  @ValidateIf((_o, val) => val !== null && val !== undefined)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional({ example: 88.3639, nullable: true })
  @IsOptional()
  @ValidateIf((_o, val) => val !== null && val !== undefined)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiPropertyOptional({ example: 150, minimum: 20, maximum: 5000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(20)
  @Max(5000)
  dineInMaxDistanceMeters?: number;

  @ApiPropertyOptional({ example: 5, minimum: 0.2, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.2)
  @Max(200)
  deliveryMaxDistanceKm?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  allowDeliveryOrders?: boolean;

  @ApiPropertyOptional({ type: [OperatingHourInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => OperatingHourInputDto)
  operatingHours?: OperatingHourInputDto[];
}

export class UpdateBranchStatusDto {
  @ApiProperty({ enum: BranchStatus })
  @IsEnum(BranchStatus)
  status: BranchStatus;
}

export class ListBranchesQueryDto {
  @ApiPropertyOptional({ enum: BranchStatus })
  @IsOptional()
  @IsEnum(BranchStatus)
  status?: BranchStatus;
}
