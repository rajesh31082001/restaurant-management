import {
  Body,
  Controller,
  Get,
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
import { PlaceCustomerOrderDto } from './dto/customer-orders.dto.js';
import { OrdersService } from './orders.service.js';

@ApiTags('Public Delivery Storefront')
@Public()
@Controller('delivery/resolve/:deliveryToken')
export class DeliveryOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @ApiOperation({
    summary:
      'Resolve a public branch delivery link (e.g. Google Maps Order Online link) without table binding',
  })
  @ApiOkResponse({ description: 'Branch storefront metadata and delivery radius' })
  resolveDeliveryLink(@Param('deliveryToken') deliveryToken: string) {
    return this.ordersService.resolveDeliveryToken(deliveryToken);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('orders')
  @ApiOperation({
    summary:
      'Place a standalone DELIVERY order without occupying any restaurant table',
  })
  @ApiCreatedResponse({
    description: 'Delivery order created or idempotent replay returned',
  })
  placeDeliveryOrder(
    @Param('deliveryToken') deliveryToken: string,
    @Body() dto: PlaceCustomerOrderDto,
    @Req() req: Request,
  ) {
    return this.ordersService.placeDeliveryOrder(deliveryToken, dto, req.ip);
  }

  @Get('orders')
  @ApiOperation({
    summary:
      'Track delivery orders belonging to the caller using private tracking tokens',
  })
  @ApiOkResponse({ description: 'Caller delivery orders and statuses' })
  getDeliveryOrders(
    @Param('deliveryToken') deliveryToken: string,
    @Query('trackingTokens') trackingTokens?: string,
  ) {
    const parsedTokens = (trackingTokens ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    return this.ordersService.getDeliveryOrders(deliveryToken, parsedTokens);
  }
}
