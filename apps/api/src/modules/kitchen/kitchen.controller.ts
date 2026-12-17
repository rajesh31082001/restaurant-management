import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
  RequirePermissions,
  TenantScope,
} from '../../common/security/decorators.js';
import { Permission } from '../../common/security/permissions.js';
import {
  AssignKitchenStationDto,
  CreateKitchenStationDto,
  ListKitchenTicketsQueryDto,
  UpdateKitchenStationDto,
  UpdateKitchenTicketStatusDto,
  UpdateTicketItemStatusDto,
} from './dto/kitchen.dto.js';
import { KitchenService } from './kitchen.service.js';

@ApiTags('Kitchen Display System (KDS)')
@ApiBearerAuth()
@Controller('branches/:branchId/kitchen')
@TenantScope({ branchParam: 'branchId' })
export class KitchenController {
  constructor(private readonly kitchenService: KitchenService) {}

  @Get('stations')
  @RequirePermissions(Permission.KITCHEN_READ)
  @ApiOperation({ summary: 'List kitchen stations in a branch' })
  @ApiOkResponse({ description: 'Branch kitchen stations' })
  listStations(@CurrentTenant() tenant: TenantContext) {
    return this.kitchenService.listStations(tenant);
  }

  @Post('stations')
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({ summary: 'Create a kitchen station in a branch' })
  @ApiCreatedResponse({ description: 'Kitchen station created' })
  createStation(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateKitchenStationDto,
    @Req() req: Request,
  ) {
    return this.kitchenService.createStation(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Patch('stations/:stationId')
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({ summary: 'Update a kitchen station' })
  @ApiOkResponse({ description: 'Kitchen station updated' })
  updateStation(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('stationId', ParseUUIDPipe) stationId: string,
    @Body() dto: UpdateKitchenStationDto,
    @Req() req: Request,
  ) {
    return this.kitchenService.updateStation(
      tenant,
      stationId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Get('tickets')
  @RequirePermissions(Permission.KITCHEN_READ)
  @ApiOperation({
    summary: 'List kitchen tickets for KDS with table, order, and item details',
  })
  @ApiOkResponse({ description: 'Branch kitchen tickets' })
  listTickets(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListKitchenTicketsQueryDto,
  ) {
    return this.kitchenService.listTickets(tenant, query);
  }

  @Patch('tickets/:ticketId/assign-station')
  @RequirePermissions(Permission.KITCHEN_UPDATE)
  @ApiOperation({ summary: 'Assign a kitchen ticket to a branch station' })
  @ApiOkResponse({ description: 'Kitchen ticket station updated' })
  assignStation(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() dto: AssignKitchenStationDto,
    @Req() req: Request,
  ) {
    return this.kitchenService.assignStation(
      tenant,
      ticketId,
      actorUserId,
      dto.stationId,
      req.ip,
    );
  }

  @Patch('tickets/:ticketId/status')
  @RequirePermissions(Permission.KITCHEN_UPDATE)
  @ApiOperation({
    summary: 'Update kitchen ticket preparation status (syncs parent order)',
  })
  @ApiOkResponse({ description: 'Kitchen ticket status updated' })
  updateTicketStatus(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() dto: UpdateKitchenTicketStatusDto,
    @Req() req: Request,
  ) {
    return this.kitchenService.updateTicketStatus(
      tenant,
      ticketId,
      actorUserId,
      dto.status,
      req.ip,
    );
  }

  @Patch('tickets/:ticketId/items/:ticketItemId/status')
  @RequirePermissions(Permission.KITCHEN_UPDATE)
  @ApiOperation({
    summary:
      'Update individual item preparation status (auto-rolls up ticket/order status)',
  })
  @ApiOkResponse({ description: 'Kitchen ticket item status updated' })
  updateTicketItemStatus(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Param('ticketItemId', ParseUUIDPipe) ticketItemId: string,
    @Body() dto: UpdateTicketItemStatusDto,
    @Req() req: Request,
  ) {
    return this.kitchenService.updateTicketItemStatus(
      tenant,
      ticketId,
      ticketItemId,
      actorUserId,
      dto.status,
      req.ip,
    );
  }
}
