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
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { TenantContext } from '../../common/security/auth-types.js';
import {
  CurrentTenant,
  CurrentUser,
  RequirePermissions,
  TenantScope,
} from '../../common/security/decorators.js';
import { Permission } from '../../common/security/permissions.js';
import { BillingService } from './billing.service.js';
import {
  CreateSessionInvoiceDto,
  CreateTaxRateDto,
  ListInvoicesQueryDto,
  UpdateTaxRateDto,
  VoidInvoiceDto,
} from './dto/billing.dto.js';

@ApiTags('Billing & GST Invoices')
@ApiBearerAuth()
@Controller()
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('restaurants/:restaurantId/billing/tax-rates')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.BILLING_READ)
  @ApiOperation({ summary: 'List restaurant GST & tax rate configurations' })
  @ApiOkResponse({ description: 'Restaurant tax rates' })
  listRestaurantTaxRates(@CurrentTenant() tenant: TenantContext) {
    return this.billingService.listRestaurantTaxRates(tenant.restaurantId);
  }

  @Post('restaurants/:restaurantId/billing/tax-rates')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.BILLING_MANAGE)
  @ApiOperation({ summary: 'Create a configurable GST or tax rate' })
  @ApiCreatedResponse({ description: 'Tax rate created' })
  createTaxRate(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateTaxRateDto,
    @Req() req: Request,
  ) {
    return this.billingService.createTaxRate(
      tenant.restaurantId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Patch('restaurants/:restaurantId/billing/tax-rates/:taxRateId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.BILLING_MANAGE)
  @ApiOperation({ summary: 'Update a restaurant/branch tax rate' })
  @ApiOkResponse({ description: 'Tax rate updated' })
  updateTaxRate(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('taxRateId', ParseUUIDPipe) taxRateId: string,
    @Body() dto: UpdateTaxRateDto,
    @Req() req: Request,
  ) {
    return this.billingService.updateTaxRate(
      tenant.restaurantId,
      taxRateId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Get('branches/:branchId/billing/tax-rates')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BILLING_READ)
  @ApiOperation({ summary: 'List active tax rates applicable to a branch' })
  @ApiOkResponse({ description: 'Branch tax rates' })
  listBranchTaxRates(@CurrentTenant() tenant: TenantContext) {
    return this.billingService.listBranchTaxRates(tenant);
  }

  @Post('branches/:branchId/invoices/from-session/:sessionId')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BILLING_MANAGE)
  @ApiOperation({
    summary:
      'Generate an immutable CGST/SGST/IGST invoice from all unbilled orders in a table session',
  })
  @ApiCreatedResponse({ description: 'Invoice issued' })
  createFromSession(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: CreateSessionInvoiceDto,
    @Req() req: Request,
  ) {
    return this.billingService.createInvoiceFromSession(
      tenant,
      sessionId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Post('branches/:branchId/invoices/from-order/:orderId')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BILLING_MANAGE)
  @ApiOperation({
    summary:
      'Generate an immutable CGST/SGST/IGST invoice for a standalone delivery order (without table session)',
  })
  @ApiCreatedResponse({ description: 'Invoice issued for order' })
  createFromOrder(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: CreateSessionInvoiceDto,
    @Req() req: Request,
  ) {
    return this.billingService.createInvoiceFromOrder(
      tenant,
      orderId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Get('branches/:branchId/invoices')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BILLING_READ)
  @ApiOperation({ summary: 'List GST invoices in a branch' })
  @ApiOkResponse({ description: 'Paginated branch invoices' })
  listBranchInvoices(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListInvoicesQueryDto,
  ) {
    return this.billingService.listBranchInvoices(tenant, query);
  }

  @Get('branches/:branchId/invoices/:invoiceId')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BILLING_READ)
  @ApiOperation({ summary: 'Get detailed GST invoice with payments and refunds' })
  @ApiOkResponse({ description: 'Invoice details' })
  getBranchInvoice(
    @CurrentTenant() tenant: TenantContext,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.billingService.getBranchInvoice(tenant, invoiceId);
  }

  @Get('branches/:branchId/invoices/:invoiceId/pdf')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BILLING_READ)
  @ApiOperation({ summary: 'Download GST invoice PDF' })
  @ApiOkResponse({ description: 'PDF document stream' })
  async downloadPdf(
    @CurrentTenant() tenant: TenantContext,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Res() res: Response,
  ): Promise<void> {
    const { filename, buffer } = await this.billingService.getInvoicePdfBuffer(
      tenant,
      invoiceId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  @Post('branches/:branchId/invoices/:invoiceId/void')
  @HttpCode(HttpStatus.OK)
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BILLING_MANAGE)
  @ApiOperation({ summary: 'Void an unpaid GST invoice' })
  @ApiOkResponse({ description: 'Invoice voided' })
  voidInvoice(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Body() dto: VoidInvoiceDto,
    @Req() req: Request,
  ) {
    return this.billingService.voidInvoice(
      tenant,
      invoiceId,
      actorUserId,
      dto,
      req.ip,
    );
  }
}
