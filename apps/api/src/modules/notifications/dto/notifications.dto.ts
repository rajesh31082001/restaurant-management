import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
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
} from 'class-validator';
import {
  ConsentPurpose,
  NotificationCategory,
  NotificationEventType,
  NotificationStatus,
  NotificationTemplateStatus,
} from '../../../generated/prisma/enums.js';

const PHONE_REGEX = /^\+?[1-9]\d{7,14}$/;

export class UpsertNotificationTemplateDto {
  @ApiProperty({ enum: NotificationEventType })
  @IsEnum(NotificationEventType)
  eventType: NotificationEventType;

  @ApiProperty({ enum: NotificationCategory })
  @IsEnum(NotificationCategory)
  category: NotificationCategory;

  @ApiProperty({ example: 'order_confirmation_v1', maxLength: 120 })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  metaTemplateName: string;

  @ApiPropertyOptional({ example: 'en', default: 'en', maxLength: 15 })
  @IsOptional()
  @IsString()
  @MaxLength(15)
  languageCode?: string = 'en';

  @ApiProperty({
    example:
      'Order {{order_number}} received for Table {{table}}. Ready in about {{ready_in}} minutes.',
    maxLength: 1024,
  })
  @IsString()
  @MinLength(5)
  @MaxLength(1024)
  bodyText: string;

  @ApiPropertyOptional({
    example: ['order_number', 'table', 'ready_in'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  variableOrder?: string[];

  @ApiPropertyOptional({ enum: NotificationTemplateStatus })
  @IsOptional()
  @IsEnum(NotificationTemplateStatus)
  approvalStatus?: NotificationTemplateStatus;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class UpdateNotificationTemplateDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  metaTemplateName?: string;

  @ApiPropertyOptional({ maxLength: 1024 })
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(1024)
  bodyText?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  variableOrder?: string[];

  @ApiPropertyOptional({ enum: NotificationTemplateStatus })
  @IsOptional()
  @IsEnum(NotificationTemplateStatus)
  approvalStatus?: NotificationTemplateStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateNotificationPreferencesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  whatsappEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyOrderConfirmation?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyOrderAccepted?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyOrderPreparing?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyOrderReady?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyWaiterAlert?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyBill?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyPaymentReceipt?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyFeedbackRequest?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyServiceRecovery?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  marketingEnabled?: boolean;

  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @IsString()
  @Matches(PHONE_REGEX, {
    message: 'staffAlertWhatsappNumber must be a valid phone number',
  })
  staffAlertWhatsappNumber?: string;

  @ApiPropertyOptional({ example: '+919876543211' })
  @IsOptional()
  @IsString()
  @Matches(PHONE_REGEX, {
    message: 'ownerAlertWhatsappNumber must be a valid phone number',
  })
  ownerAlertWhatsappNumber?: string;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  metaPhoneNumberId?: string;
}

export class ListNotificationLogsQueryDto {
  @ApiPropertyOptional({ enum: NotificationStatus })
  @IsOptional()
  @IsEnum(NotificationStatus)
  status?: NotificationStatus;

  @ApiPropertyOptional({ enum: NotificationCategory })
  @IsOptional()
  @IsEnum(NotificationCategory)
  category?: NotificationCategory;

  @ApiPropertyOptional({ enum: NotificationEventType })
  @IsOptional()
  @IsEnum(NotificationEventType)
  eventType?: NotificationEventType;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 25, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 25;
}

export class SendCampaignDto {
  @ApiProperty({ example: 'camp_weekend_20', minLength: 6, maxLength: 120 })
  @IsString()
  @MinLength(6)
  @MaxLength(120)
  idempotencyKey: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  templateId?: string;

  @ApiProperty({
    example: 'Weekend Special: 15% off Signature Kebabs tonight!',
    minLength: 5,
    maxLength: 500,
  })
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  offerMessage: string;
}

export class SendServiceRecoveryAlertDto {
  @ApiProperty({ example: 'T-04', maxLength: 30 })
  @IsString()
  @MaxLength(30)
  tableNumber: string;

  @ApiProperty({ minimum: 1, maximum: 5, example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @ApiProperty({ example: 'Food arrived cold', minLength: 2, maxLength: 400 })
  @IsString()
  @MinLength(2)
  @MaxLength(400)
  comment: string;

  @ApiPropertyOptional({ example: '+919876543211' })
  @IsOptional()
  @IsString()
  @Matches(PHONE_REGEX)
  recipientPhone?: string;
}

export class UpdateCustomerConsentDto {
  @ApiProperty({ enum: ConsentPurpose })
  @IsEnum(ConsentPurpose)
  purpose: ConsentPurpose;

  @ApiProperty()
  @IsBoolean()
  isGranted: boolean;
}

export class PublicUpdateConsentDto {
  @ApiProperty({ example: '+919876543210' })
  @IsString()
  @Matches(PHONE_REGEX)
  phone: string;

  @ApiProperty({ enum: ConsentPurpose })
  @IsEnum(ConsentPurpose)
  purpose: ConsentPurpose;

  @ApiProperty()
  @IsBoolean()
  isGranted: boolean;
}
