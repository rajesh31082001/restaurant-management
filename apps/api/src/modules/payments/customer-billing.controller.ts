import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../../common/security/decorators.js';
import { CustomerCreatePaymentDto } from './dto/payments.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Customer QR Billing')
@Public()
@Controller('qr/resolve/:token')
export class CustomerBillingController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('invoice')
  @ApiOperation({
    summary: 'Fetch or generate GST invoice and balance summary for an active QR table session',
  })
  @ApiOkResponse({ description: 'Customer table session invoice' })
  getInvoice(@Param('token') token: string, @Req() req: Request) {
    return this.paymentsService.getOrIssueCustomerInvoice(token, req.ip);
  }

  @Post('payments')
  @ApiOperation({
    summary:
      'Initiate online payment or generate a free upi://pay QR code for the customer table invoice',
  })
  @ApiCreatedResponse({ description: 'Payment link or UPI QR generated' })
  initiatePayment(
    @Param('token') token: string,
    @Body() dto: CustomerCreatePaymentDto,
    @Req() req: Request,
  ) {
    return this.paymentsService.initiateCustomerPayment(token, dto, req.ip);
  }
}
