import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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

@ApiTags('Public Delivery Billing')
@Public()
@Controller('delivery/resolve/:deliveryToken/orders/:orderId')
export class DeliveryBillingController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('invoice')
  @ApiOperation({
    summary:
      'Fetch or generate GST invoice for a standalone delivery order using its private trackingToken',
  })
  @ApiOkResponse({ description: 'Delivery order GST invoice' })
  getInvoice(
    @Param('deliveryToken') deliveryToken: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Query('trackingToken') trackingToken = '',
    @Req() req: Request,
  ) {
    return this.paymentsService.getOrIssueDeliveryOrderInvoice(
      deliveryToken,
      orderId,
      trackingToken,
      req.ip,
    );
  }

  @Post('payments')
  @ApiOperation({
    summary:
      'Initiate online payment or generate a free upi://pay QR code for a standalone delivery order',
  })
  @ApiCreatedResponse({ description: 'Payment link or UPI QR generated' })
  initiatePayment(
    @Param('deliveryToken') deliveryToken: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Query('trackingToken') trackingToken = '',
    @Body() dto: CustomerCreatePaymentDto,
    @Req() req: Request,
  ) {
    return this.paymentsService.initiateDeliveryOrderPayment(
      deliveryToken,
      orderId,
      trackingToken,
      dto,
      req.ip,
    );
  }
}
