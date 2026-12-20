import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { IsIanaTimeZone } from '../../../common/validators/is-timezone.validator.js';
import { RestaurantStatus } from '../../../generated/prisma/enums.js';
import {
  GSTIN_REGEX,
  UPI_VPA_REGEX,
} from '../../restaurants/dto/restaurants.dto.js';

export class PaginationQueryDto {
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

export class ListPlatformRestaurantsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: RestaurantStatus })
  @IsOptional()
  @IsEnum(RestaurantStatus)
  status?: RestaurantStatus;
}

export class UpdateRestaurantStatusDto {
  @ApiProperty({ enum: RestaurantStatus })
  @IsEnum(RestaurantStatus)
  status: RestaurantStatus;
}

export class CreatePlatformRestaurantWithOwnerDto {
  @ApiProperty({ example: 'Ananya Sen', maxLength: 150 })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  ownerName: string;

  @ApiProperty({ example: 'owner@royalbiryani.in' })
  @IsEmail()
  @MaxLength(320)
  ownerEmail: string;

  @ApiProperty({ example: 'OwnerPass@123', minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  ownerPassword: string;

  @ApiPropertyOptional({ example: '+919876543210', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ownerPhone?: string;

  @ApiProperty({ example: 'Royal Biryani House', maxLength: 150 })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  restaurantName: string;

  @ApiPropertyOptional({ example: 'Royal Hospitality Pvt Ltd', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string;

  @ApiPropertyOptional({ example: 'royal-biryani-house', maxLength: 100 })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'restaurantSlug must be lowercase alphanumeric with hyphens',
  })
  @MaxLength(100)
  restaurantSlug?: string;

  @ApiPropertyOptional({ example: '19AABCU9603R1ZM', maxLength: 15 })
  @IsOptional()
  @IsString()
  @Matches(GSTIN_REGEX, {
    message: 'gstin must be a valid 15-character Indian GSTIN',
  })
  gstin?: string;

  @ApiPropertyOptional({ example: 'royalbiryani@okaxis', maxLength: 120 })
  @IsOptional()
  @IsString()
  @Matches(UPI_VPA_REGEX, {
    message: 'upiVpa must be a valid UPI ID',
  })
  upiVpa?: string;

  @ApiPropertyOptional({ example: 'Royal Biryani House', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  upiPayeeName?: string;

  @ApiPropertyOptional({ example: 'Park Street Flagship', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  branchName?: string;

  @ApiPropertyOptional({ example: 'PRK01', maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  branchCode?: string;

  @ApiPropertyOptional({ example: 'Kolkata', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata', default: 'Asia/Kolkata' })
  @IsOptional()
  @IsIanaTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ enum: RestaurantStatus, default: RestaurantStatus.ACTIVE })
  @IsOptional()
  @IsEnum(RestaurantStatus)
  status?: RestaurantStatus;
}
