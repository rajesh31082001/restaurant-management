import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { OrderType } from '../../../generated/prisma/enums.js';

export class OrderItemAddonSelectionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  addonId: string;

  @ApiProperty({ minimum: 1, maximum: 20, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  quantity: number;
}

export class OrderItemSelectionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  menuItemId: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiProperty({ minimum: 1, maximum: 50, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  quantity: number;

  @ApiPropertyOptional({ example: 'Less spicy, no onions', maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  specialInstructions?: string;

  @ApiPropertyOptional({ type: [OrderItemAddonSelectionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => OrderItemAddonSelectionDto)
  addons?: OrderItemAddonSelectionDto[];
}

export class PlaceCustomerOrderDto {
  @ApiProperty({
    example: 'ck_8f1c9a2e4b7d',
    minLength: 8,
    maxLength: 120,
    description: 'Client-generated idempotency key to prevent duplicate orders',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  idempotencyKey: string;

  @ApiPropertyOptional({ example: 'Aarav Sen', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  customerName?: string;

  @ApiProperty({
    example: '+919876543210',
    description: 'Customer WhatsApp phone number (8-15 digits, optional + prefix)',
  })
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'whatsappNumber must be a valid phone number (e.g. +919876543210)',
  })
  whatsappNumber: string;

  @ApiProperty({
    example: true,
    description: 'Consent to receive order updates and receipts on WhatsApp',
  })
  @IsBoolean()
  whatsappOrderUpdatesConsent: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  whatsappMarketingConsent?: boolean;

  @ApiPropertyOptional({ example: 'Serve starters first', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  specialInstructions?: string;

  @ApiPropertyOptional({ enum: OrderType, default: OrderType.DINE_IN })
  @IsOptional()
  @IsEnum(OrderType)
  orderType?: OrderType;

  @ApiPropertyOptional({
    example: 'Flat 4B, Park Mansions, Park Street, Kolkata 700016',
    maxLength: 500,
  })
  @ValidateIf((o: PlaceCustomerOrderDto) => o.orderType === OrderType.DELIVERY)
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  deliveryAddress?: string;

  @ApiPropertyOptional({ example: 22.5726 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-90)
  @Max(90)
  customerLatitude?: number;

  @ApiPropertyOptional({ example: 88.3639 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(-180)
  @Max(180)
  customerLongitude?: number;

  @ApiProperty({ type: [OrderItemSelectionDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderItemSelectionDto)
  items: OrderItemSelectionDto[];
}

export class CreateWaiterCallDto {
  @ApiPropertyOptional({ example: 'Need extra napkins and water', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  reason?: string;
}

export class RequestBillDto {
  @ApiPropertyOptional({ example: 'Paying via UPI', maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}
