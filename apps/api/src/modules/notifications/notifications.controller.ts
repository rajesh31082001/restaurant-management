import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { TenantContext } from '../../common/security/auth-types.js';
import {
  CurrentTenant,
  CurrentUser,
  Public,
  RequirePermissions,
  TenantScope,
} from '../../common/security/decorators.js';
import { Permission } from '../../common/security/permissions.js';
import {
  ListNotificationLogsQueryDto,
  PublicUpdateConsentDto,
  SendCampaignDto,
  SendServiceRecoveryAlertDto,
  UpdateCustomerConsentDto,
  UpdateNotificationPreferencesDto,
  UpdateNotificationTemplateDto,
  UpsertNotificationTemplateDto,
} from './dto/notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('WhatsApp Notifications & Opt-In')
@Controller()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Public()
  @Patch('qr/resolve/:token/consents')
  @ApiOperation({
    summary:
      'Allow a QR customer to opt in or opt out of WhatsApp order updates, receipts, or marketing',
  })
  @ApiOkResponse({ description: 'Customer WhatsApp consent updated' })
  publicUpdateConsent(
    @Param('token') token: string,
    @Body() dto: PublicUpdateConsentDto,
  ) {
    return this.notificationsService.publicUpdateConsentByQr(token, dto);
  }

  @ApiBearerAuth()
  @Get('branches/:branchId/notifications/preferences')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_READ)
  @ApiOperation({ summary: 'Get branch WhatsApp notification preferences' })
  @ApiOkResponse({ description: 'Branch notification preferences' })
  getPreferences(@CurrentTenant() tenant: TenantContext) {
    return this.notificationsService.getBranchPreferences(tenant);
  }

  @ApiBearerAuth()
  @Put('branches/:branchId/notifications/preferences')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({ summary: 'Update branch WhatsApp notification preferences' })
  @ApiOkResponse({ description: 'Updated notification preferences' })
  updatePreferences(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: UpdateNotificationPreferencesDto,
    @Req() req: Request,
  ) {
    return this.notificationsService.updateBranchPreferences(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/notifications/templates')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.RESTAURANT_READ)
  @ApiOperation({
    summary: 'List custom approved templates and default template catalog',
  })
  @ApiOkResponse({ description: 'WhatsApp templates catalog' })
  listTemplates(@CurrentTenant() tenant: TenantContext) {
    return this.notificationsService.listTemplates(tenant.restaurantId);
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/notifications/templates')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.RESTAURANT_UPDATE)
  @ApiOperation({ summary: 'Create or update an approved WhatsApp template' })
  @ApiCreatedResponse({ description: 'Template saved' })
  upsertTemplate(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: UpsertNotificationTemplateDto,
    @Req() req: Request,
  ) {
    return this.notificationsService.upsertTemplate(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Patch('restaurants/:restaurantId/notifications/templates/:templateId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.RESTAURANT_UPDATE)
  @ApiOperation({ summary: 'Update a custom notification template' })
  @ApiOkResponse({ description: 'Template updated' })
  updateTemplate(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() dto: UpdateNotificationTemplateDto,
    @Req() req: Request,
  ) {
    return this.notificationsService.updateTemplate(
      tenant.restaurantId,
      templateId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Get('branches/:branchId/notifications/logs')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_READ)
  @ApiOperation({
    summary:
      'List WhatsApp notification delivery, retry, failure, and consent-skip logs',
  })
  @ApiOkResponse({ description: 'Paginated notification logs' })
  listLogs(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListNotificationLogsQueryDto,
  ) {
    return this.notificationsService.listLogs(tenant, query);
  }

  @ApiBearerAuth()
  @Post('branches/:branchId/notifications/campaigns')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({
    summary:
      'Queue a promotional WhatsApp campaign strictly to opted-in customers',
  })
  @ApiCreatedResponse({ description: 'Campaign dispatch summary' })
  sendCampaign(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: SendCampaignDto,
    @Req() req: Request,
  ) {
    return this.notificationsService.sendPromotionalCampaign(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Post('branches/:branchId/notifications/service-recovery-alert')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_READ)
  @ApiOperation({
    summary:
      'Queue a private owner/manager service recovery alert for negative dining experience',
  })
  @ApiCreatedResponse({ description: 'Service recovery alert queued' })
  sendRecoveryAlert(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: SendServiceRecoveryAlertDto,
    @Req() req: Request,
  ) {
    return this.notificationsService.sendServiceRecoveryAlert(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/customers/consents')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.RESTAURANT_READ)
  @ApiOperation({ summary: 'List customer WhatsApp opt-in/opt-out consent records' })
  @ApiOkResponse({ description: 'Customer WhatsApp consent records' })
  listCustomerConsents(@CurrentTenant() tenant: TenantContext) {
    return this.notificationsService.listCustomerConsents(tenant.restaurantId);
  }

  @ApiBearerAuth()
  @Patch('restaurants/:restaurantId/customers/:customerId/consents')
  @HttpCode(HttpStatus.OK)
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.RESTAURANT_UPDATE)
  @ApiOperation({
    summary: 'Update a customer WhatsApp consent preference (opt-in / opt-out)',
  })
  @ApiOkResponse({ description: 'Customer consent updated' })
  updateCustomerConsent(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: UpdateCustomerConsentDto,
    @Req() req: Request,
  ) {
    return this.notificationsService.updateCustomerConsent(
      tenant.restaurantId,
      customerId,
      actorUserId,
      dto,
      req.ip,
    );
  }
}
