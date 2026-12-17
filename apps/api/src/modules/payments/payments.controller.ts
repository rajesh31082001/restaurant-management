import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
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
  RequirePermissions,
  TenantScope,
} from '../../common/security/decorators.js';
import { Permission } from '../../common/security/permissions.js';
import {
  ConfirmManualPaymentDto,
  CreatePaymentDto,
  CreateRefundDto,
} from './dto/payments.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments & Refunds')
@ApiBearerAuth()
@Controller('branches/:branchId')
@TenantScope({ branchParam: 'branchId' })
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('invoices/:invoiceId/payments')
  @RequirePermissions(Permission.BILLING_MANAGE)
  @ApiOperation({
    summary:
      'Initiate a payment (Cash, UPI Deep-Link QR, Razorpay, Cashfree, or Dev Sandbox) on an invoice',
  })
  @ApiCreatedResponse({ description: 'Payment recorded or initiated' })
  createPayment(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Body() dto: CreatePaymentDto,
    @Req() req: Request,
  ) {
    return this.paymentsService.createStaffPayment(
      tenant,
      invoiceId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Post('payments/:paymentId/confirm-manual')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(Permission.BILLING_MANAGE)
  @ApiOperation({
    summary:
      'Confirm a pending UPI deep-link or manual counter payment after verifying UTR/slip reference',
  })
  @ApiOkResponse({ description: 'Payment captured and invoice updated' })
  confirmManualPayment(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() dto: ConfirmManualPaymentDto,
    @Req() req: Request,
  ) {
    return this.paymentsService.confirmManualPayment(
      tenant,
      paymentId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Post('payments/:paymentId/refunds')
  @RequirePermissions(Permission.BILLING_MANAGE)
  @ApiOperation({ summary: 'Issue a full or partial auditable refund on a payment' })
  @ApiCreatedResponse({ description: 'Refund created' })
  createRefund(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() dto: CreateRefundDto,
    @Req() req: Request,
  ) {
    return this.paymentsService.createRefund(
      tenant,
      paymentId,
      actorUserId,
      dto,
      req.ip,
    );
  }
}
