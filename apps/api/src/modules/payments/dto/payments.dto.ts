import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  PaymentMethod,
  PaymentProviderType,
} from '../../../generated/prisma/enums.js';

export class CreatePaymentDto {
  @ApiProperty({ example: 'pay_8f1c9a2e4b7d', minLength: 8, maxLength: 120 })
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  idempotencyKey: string;

  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @ApiPropertyOptional({ enum: PaymentProviderType })
  @IsOptional()
  @IsEnum(PaymentProviderType)
  provider?: PaymentProviderType;

  @ApiPropertyOptional({
    description:
      'Optional partial/split payment amount (defaults to remaining invoice balance due)',
    minimum: 0.01,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount?: number;

  @ApiPropertyOptional({ minimum: 0, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  tipAmount?: number;

  @ApiPropertyOptional({
    description:
      'Applies to counter CASH / CARD POS payments captured immediately by cashier',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  confirmImmediately?: boolean;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;
}

export class CustomerCreatePaymentDto {
  @ApiProperty({ example: 'cust_pay_8f1c9a2e', minLength: 8, maxLength: 120 })
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  idempotencyKey: string;

  @ApiProperty({
    enum: [
      PaymentMethod.UPI_QR,
      PaymentMethod.UPI_INTENT,
      PaymentMethod.GATEWAY_LINK,
      PaymentMethod.CARD,
    ],
  })
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @ApiPropertyOptional({
    enum: [
      PaymentProviderType.UPI_DEEP_LINK,
      PaymentProviderType.DEV_SANDBOX,
      PaymentProviderType.RAZORPAY,
      PaymentProviderType.CASHFREE,
    ],
  })
  @IsOptional()
  @IsEnum(PaymentProviderType)
  provider?: PaymentProviderType;

  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount?: number;

  @ApiPropertyOptional({ minimum: 0, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  tipAmount?: number;
}

export class ConfirmManualPaymentDto {
  @ApiProperty({
    example: 'UTR432198765432',
    description: 'Bank UTR, UPI transaction reference, or card POS slip auth code',
    minLength: 3,
    maxLength: 120,
  })
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  referenceNumber: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CreateRefundDto {
  @ApiProperty({ example: 'ref_8f1c9a2e4b7d', minLength: 8, maxLength: 120 })
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  idempotencyKey: string;

  @ApiPropertyOptional({
    description: 'Refund amount (defaults to remaining refundable captured amount)',
    minimum: 0.01,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount?: number;

  @ApiProperty({ minLength: 3, maxLength: 300 })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}
