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
} from '@nestjs/common';
import {
  ApiBearerAuth,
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
  AcceptOrderDto,
  AddOrderItemsDto,
  CreateStaffOrderDto,
  ListBranchOrdersQueryDto,
  RejectOrCancelOrderDto,
  TransitionOrderStatusDto,
} from './dto/staff-orders.dto.js';
import { OrdersService } from './orders.service.js';

@ApiTags('Branch Orders')
@ApiBearerAuth()
@Controller('branches/:branchId/orders')
@TenantScope({ branchParam: 'branchId' })
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @RequirePermissions(Permission.ORDER_READ)
  @ApiOperation({
    summary: 'List active and historical orders for an authorized branch',
  })
  @ApiOkResponse({ description: 'Paginated branch orders' })
  listBranchOrders(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListBranchOrdersQueryDto,
  ) {
    return this.ordersService.listBranchOrders(tenant, query);
  }

  @Post()
  @RequirePermissions(Permission.ORDER_CREATE)
  @ApiOperation({
    summary: 'Create a staff order for a branch table (opens or reuses active session)',
  })
  @ApiOkResponse({ description: 'Staff order created' })
  createStaffOrder(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateStaffOrderDto,
    @Req() req: Request,
  ) {
    return this.ordersService.createStaffOrder(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Post(':orderId/items')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(Permission.ORDER_CREATE)
  @ApiOperation({
    summary:
      'Add additional menu items to an existing active order and sync kitchen tickets',
  })
  @ApiOkResponse({ description: 'Order updated with additional items' })
  addOrderItems(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: AddOrderItemsDto,
    @Req() req: Request,
  ) {
    return this.ordersService.addItemsToOrder(
      tenant,
      orderId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Get(':orderId')
  @RequirePermissions(Permission.ORDER_READ)
  @ApiOperation({ summary: 'Get detailed order state, items, and history' })
  @ApiOkResponse({ description: 'Order details' })
  getBranchOrder(
    @CurrentTenant() tenant: TenantContext,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.ordersService.getBranchOrder(tenant, orderId);
  }

  @Post(':orderId/accept')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(Permission.KITCHEN_UPDATE)
  @ApiOperation({
    summary: 'Accept a placed order and generate a kitchen ticket',
  })
  @ApiOkResponse({ description: 'Order accepted and kitchen ticket created' })
  acceptOrder(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: AcceptOrderDto,
    @Req() req: Request,
  ) {
    return this.ordersService.acceptOrder(
      tenant,
      orderId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Post(':orderId/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(Permission.KITCHEN_UPDATE)
  @ApiOperation({ summary: 'Reject a newly placed order with a reason' })
  @ApiOkResponse({ description: 'Order rejected' })
  rejectOrder(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: RejectOrCancelOrderDto,
    @Req() req: Request,
  ) {
    return this.ordersService.rejectOrder(
      tenant,
      orderId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Post(':orderId/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(Permission.ORDER_MANAGE)
  @ApiOperation({ summary: 'Cancel an order (authorized staff)' })
  @ApiOkResponse({ description: 'Order cancelled' })
  cancelOrder(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: RejectOrCancelOrderDto,
    @Req() req: Request,
  ) {
    return this.ordersService.cancelOrder(
      tenant,
      orderId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Patch(':orderId/status')
  @RequirePermissions(Permission.ORDER_READ)
  @ApiOperation({
    summary: 'Transition order status along the validated kitchen/service workflow',
  })
  @ApiOkResponse({ description: 'Order status transitioned' })
  transitionStatus(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: TransitionOrderStatusDto,
    @Req() req: Request,
  ) {
    return this.ordersService.transitionOrderStatus(
      tenant,
      orderId,
      actorUserId,
      dto,
      req.ip,
    );
  }
}
