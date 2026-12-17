import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  KitchenTicketStatus,
  OrderItemStatus,
} from '../../../generated/prisma/enums.js';

export class CreateKitchenStationDto {
  @ApiProperty({ example: 'Hot Grill & Tandoor', maxLength: 100 })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: 'TANDOOR', maxLength: 30 })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{2,30}$/, {
    message: 'code must be 2-30 alphanumeric, hyphen, or underscore characters',
  })
  code: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateKitchenStationDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListKitchenTicketsQueryDto {
  @ApiPropertyOptional({ enum: KitchenTicketStatus })
  @IsOptional()
  @IsEnum(KitchenTicketStatus)
  status?: KitchenTicketStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  stationId?: string;
}

export class UpdateKitchenTicketStatusDto {
  @ApiProperty({ enum: KitchenTicketStatus })
  @IsEnum(KitchenTicketStatus)
  status: KitchenTicketStatus;
}

export class AssignKitchenStationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  stationId: string;
}

export class UpdateTicketItemStatusDto {
  @ApiProperty({ enum: OrderItemStatus })
  @IsEnum(OrderItemStatus)
  status: OrderItemStatus;
}
