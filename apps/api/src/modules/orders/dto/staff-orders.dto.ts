import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { OrderStatus, OrderType } from '../../../generated/prisma/enums.js';
import { OrderItemSelectionDto } from './customer-orders.dto.js';

export class ListBranchOrdersQueryDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @ApiPropertyOptional({ enum: OrderType })
  @IsOptional()
  @IsEnum(OrderType)
  orderType?: OrderType;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tableId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tableSessionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({
    description:
      'When true, returns only active orders (PLACED, ACCEPTED, PREPARING, READY, SERVED)',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  activeOnly?: boolean;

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

export class AcceptOrderDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  stationId?: string;

  @ApiPropertyOptional({ example: 20, minimum: 1, maximum: 180 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(180)
  estimatedPrepMinutes?: number;
}

export class RejectOrCancelOrderDto {
  @ApiProperty({ example: 'Item unavailable for tonight', minLength: 3, maxLength: 300 })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}

export class TransitionOrderStatusDto {
  @ApiProperty({ enum: OrderStatus })
  @IsEnum(OrderStatus)
  status: OrderStatus;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class CreateStaffOrderDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tableId: string;

  @ApiProperty({
    example: 'st_8f1c9a2e4b7d',
    minLength: 8,
    maxLength: 120,
    description: 'Client-generated idempotency key to prevent duplicate orders',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  idempotencyKey: string;

  @ApiPropertyOptional({ example: 'Walk-in Guest', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  customerName?: string;

  @ApiPropertyOptional({
    example: '+919876543210',
    description: 'Optional customer phone number',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'customerWhatsapp must be a valid phone number (e.g. +919876543210)',
  })
  customerWhatsapp?: string;

  @ApiPropertyOptional({ example: 'Serve starters first', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  specialInstructions?: string;

  @ApiProperty({ type: [OrderItemSelectionDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderItemSelectionDto)
  items: OrderItemSelectionDto[];
}

export class AddOrderItemsDto {
  @ApiProperty({ type: [OrderItemSelectionDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderItemSelectionDto)
  items: OrderItemSelectionDto[];

  @ApiPropertyOptional({
    example: 'Table requested an extra garlic naan',
    maxLength: 300,
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Optional target station when supplemental ticket creation is needed',
  })
  @IsOptional()
  @IsUUID()
  stationId?: string;
}
