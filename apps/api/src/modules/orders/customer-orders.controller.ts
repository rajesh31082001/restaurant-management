import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/security/decorators.js';
import {
  CreateWaiterCallDto,
  PlaceCustomerOrderDto,
  RequestBillDto,
} from './dto/customer-orders.dto.js';
import { OrdersService } from './orders.service.js';

@ApiTags('Customer QR Ordering')
@Public()
@Controller('qr/resolve/:token')
export class CustomerOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('orders')
  @ApiOperation({
    summary:
      'Place a customer order anchored to the table QR token with idempotency protection',
  })
  @ApiCreatedResponse({ description: 'Order created or idempotent replay returned' })
  placeOrder(
    @Param('token') token: string,
    @Body() dto: PlaceCustomerOrderDto,
    @Req() req: Request,
  ) {
    return this.ordersService.placeCustomerOrder(token, dto, req.ip);
  }

  @Get('orders')
  @ApiOperation({
    summary:
      'Track all orders for the current active QR table session (plus optional delivery trackingTokens)',
  })
  @ApiOkResponse({ description: 'Session orders and statuses' })
  getSessionOrders(
    @Param('token') token: string,
    @Query('trackingTokens') trackingTokens?: string,
  ) {
    const parsedTokens = (trackingTokens ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    return this.ordersService.getCustomerSessionOrders(token, parsedTokens);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('waiter-call')
  @ApiOperation({ summary: 'Send a one-tap waiter assistance request' })
  @ApiCreatedResponse({ description: 'Waiter call recorded' })
  callWaiter(
    @Param('token') token: string,
    @Body() dto: CreateWaiterCallDto,
    @Req() req: Request,
  ) {
    return this.ordersService.createWaiterCall(token, dto, req.ip);
  }

  @Post('bill-request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request the bill for the active table session' })
  @ApiOkResponse({ description: 'Table session marked as BILL_REQUESTED' })
  requestBill(
    @Param('token') token: string,
    @Body() dto: RequestBillDto,
    @Req() req: Request,
  ) {
    return this.ordersService.requestBill(token, dto, req.ip);
  }
}
