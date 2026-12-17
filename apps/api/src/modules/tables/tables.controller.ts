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
  Public,
  RequirePermissions,
  TenantScope,
} from '../../common/security/decorators.js';
import { Permission } from '../../common/security/permissions.js';
import {
  AssignWaiterDto,
  CloseTableSessionDto,
  CreateTableDto,
  ListTableSessionsQueryDto,
  ListTablesQueryDto,
  ListWaiterCallsQueryDto,
  OpenTableSessionDto,
  PublicOpenSessionDto,
  QrDownloadQueryDto,
  RegenerateQrDto,
  StaffRequestBillDto,
  ToggleQrStatusDto,
  UpdateTableDto,
} from './dto/tables.dto.js';
import { TablesService } from './tables.service.js';

@ApiTags('Tables & QR')
@Controller()
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  // --------------------------------
  // PUBLIC QR RESOLUTION & SESSION
  // --------------------------------

  @Public()
  @Get('qr/resolve/:token')
  @ApiOperation({
    summary:
      'Resolve and validate a table QR token to its restaurant, branch, and table',
  })
  @ApiOkResponse({ description: 'Validated restaurant, branch, and table' })
  resolveQrToken(@Param('token') token: string) {
    return this.tablesService.resolveQrToken(token);
  }

  @Public()
  @Post('qr/resolve/:token/session')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Open or join an active table session using a valid table QR token',
  })
  @ApiOkResponse({ description: 'Active table session returned' })
  startOrJoinQrSession(
    @Param('token') token: string,
    @Body() dto: PublicOpenSessionDto,
    @Req() req: Request,
  ) {
    return this.tablesService.startOrJoinQrSession(token, dto, req.ip);
  }

  // --------------------------------
  // BRANCH TABLE MANAGEMENT
  // --------------------------------

  @ApiBearerAuth()
  @Get('branches/:branchId/tables')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_READ)
  @ApiOperation({ summary: 'List tables and active QR/session state for a branch' })
  @ApiOkResponse({ description: 'Branch tables list' })
  listTables(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListTablesQueryDto,
  ) {
    return this.tablesService.listTables(tenant, query);
  }

  @ApiBearerAuth()
  @Post('branches/:branchId/tables')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_MANAGE)
  @ApiOperation({ summary: 'Create a table and generate its secure QR token' })
  @ApiCreatedResponse({ description: 'Table created' })
  createTable(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateTableDto,
    @Req() req: Request,
  ) {
    return this.tablesService.createTable(tenant, actorUserId, dto, req.ip);
  }

  @ApiBearerAuth()
  @Get('branches/:branchId/tables/:tableId')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_READ)
  @ApiOperation({ summary: 'Get table details and QR token history' })
  @ApiOkResponse({ description: 'Table details' })
  getTable(
    @CurrentTenant() tenant: TenantContext,
    @Param('tableId', ParseUUIDPipe) tableId: string,
  ) {
    return this.tablesService.getTable(tenant, tableId);
  }

  @ApiBearerAuth()
  @Patch('branches/:branchId/tables/:tableId')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_MANAGE)
  @ApiOperation({ summary: 'Update table number, label, capacity, or status' })
  @ApiOkResponse({ description: 'Table updated' })
  updateTable(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() dto: UpdateTableDto,
    @Req() req: Request,
  ) {
    return this.tablesService.updateTable(
      tenant,
      tableId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  // --------------------------------
  // QR GENERATION, DOWNLOAD & LIFECYCLE
  // --------------------------------

  @ApiBearerAuth()
  @Get('branches/:branchId/tables/:tableId/qr')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_READ)
  @ApiOperation({ summary: 'Get active QR link and PNG Data URL for a table' })
  @ApiOkResponse({ description: 'Active QR code payload' })
  getActiveQr(
    @CurrentTenant() tenant: TenantContext,
    @Param('tableId', ParseUUIDPipe) tableId: string,
  ) {
    return this.tablesService.getActiveQrDetails(tenant, tableId);
  }

  @ApiBearerAuth()
  @Get('branches/:branchId/tables/:tableId/qr/download')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_READ)
  @ApiOperation({ summary: 'Download printable QR code image (PNG or SVG)' })
  @ApiOkResponse({ description: 'Printable QR image binary or SVG' })
  async downloadQr(
    @CurrentTenant() tenant: TenantContext,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Query() query: QrDownloadQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const rendered = await this.tablesService.renderPrintableQr(
      tenant,
      tableId,
      query.format ?? 'png',
    );
    res.setHeader('Content-Type', rendered.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${rendered.filename}"`,
    );
    res.send(rendered.body);
  }

  @ApiBearerAuth()
  @Post('branches/:branchId/tables/:tableId/qr/regenerate')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_MANAGE)
  @ApiOperation({
    summary:
      'Revoke previous active QR tokens for a table and generate a new secure token',
  })
  @ApiCreatedResponse({ description: 'New QR token generated' })
  regenerateQr(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() dto: RegenerateQrDto,
    @Req() req: Request,
  ) {
    return this.tablesService.regenerateQrToken(
      tenant,
      tableId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Patch('branches/:branchId/tables/:tableId/qr/:tokenId/status')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_MANAGE)
  @ApiOperation({ summary: 'Activate or deactivate a specific table QR token' })
  @ApiOkResponse({ description: 'QR token status updated' })
  toggleQrStatus(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Param('tokenId', ParseUUIDPipe) tokenId: string,
    @Body() dto: ToggleQrStatusDto,
    @Req() req: Request,
  ) {
    return this.tablesService.setQrTokenActive(
      tenant,
      tableId,
      tokenId,
      actorUserId,
      dto.isActive,
      req.ip,
    );
  }

  // --------------------------------
  // TABLE SESSIONS (STAFF)
  // --------------------------------

  @ApiBearerAuth()
  @Get('branches/:branchId/sessions')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_READ)
  @ApiOperation({ summary: 'List table sessions in a branch' })
  @ApiOkResponse({ description: 'Branch table sessions' })
  listSessions(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListTableSessionsQueryDto,
  ) {
    return this.tablesService.listBranchSessions(tenant, query);
  }

  @ApiBearerAuth()
  @Get('branches/:branchId/staff/waiters')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_READ)
  @ApiOperation({
    summary: 'List active staff members eligible for waiter assignment in a branch',
  })
  @ApiOkResponse({ description: 'Assignable waiters' })
  listAssignableWaiters(@CurrentTenant() tenant: TenantContext) {
    return this.tablesService.listAssignableWaiters(tenant);
  }

  @ApiBearerAuth()
  @Get('branches/:branchId/sessions/:sessionId')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_READ)
  @ApiOperation({
    summary: 'Get detailed table session with orders, waiter calls, and billing summary',
  })
  @ApiOkResponse({ description: 'Detailed table session' })
  getSession(
    @CurrentTenant() tenant: TenantContext,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.tablesService.getBranchSession(tenant, sessionId);
  }

  @ApiBearerAuth()
  @Post('branches/:branchId/tables/:tableId/sessions')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_MANAGE)
  @ApiOperation({ summary: 'Open a new dining session for a table' })
  @ApiCreatedResponse({ description: 'Table session opened' })
  openSession(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() dto: OpenTableSessionDto,
    @Req() req: Request,
  ) {
    return this.tablesService.openTableSession(
      tenant,
      tableId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Patch('branches/:branchId/sessions/:sessionId/assign-waiter')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_MANAGE)
  @ApiOperation({ summary: 'Assign or unassign a waiter to an active table session' })
  @ApiOkResponse({ description: 'Waiter assignment updated' })
  assignWaiter(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: AssignWaiterDto,
    @Req() req: Request,
  ) {
    return this.tablesService.assignWaiterToSession(
      tenant,
      sessionId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Post('branches/:branchId/sessions/:sessionId/request-bill')
  @HttpCode(HttpStatus.OK)
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_READ)
  @ApiOperation({
    summary: 'Mark an active table session as BILL_REQUESTED (waiter/cashier/manager)',
  })
  @ApiOkResponse({ description: 'Bill requested' })
  staffRequestBill(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: StaffRequestBillDto,
    @Req() req: Request,
  ) {
    return this.tablesService.staffRequestBill(
      tenant,
      sessionId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Post('branches/:branchId/sessions/:sessionId/close')
  @HttpCode(HttpStatus.OK)
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_READ)
  @ApiOperation({
    summary:
      'Close an active table session (blocks unresolved obligations unless authorized force-close)',
  })
  @ApiOkResponse({ description: 'Table session closed' })
  closeSession(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: CloseTableSessionDto,
    @Req() req: Request,
  ) {
    return this.tablesService.closeTableSession(
      tenant,
      sessionId,
      actorUserId,
      dto,
      req.ip,
    );
  }

  // --------------------------------
  // WAITER CALLS (STAFF)
  // --------------------------------

  @ApiBearerAuth()
  @Get('branches/:branchId/waiter-calls')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_READ)
  @ApiOperation({ summary: 'List waiter assistance calls for a branch' })
  @ApiOkResponse({ description: 'Branch waiter calls' })
  listWaiterCalls(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListWaiterCallsQueryDto,
  ) {
    return this.tablesService.listWaiterCalls(tenant, query);
  }

  @ApiBearerAuth()
  @Post('branches/:branchId/waiter-calls/:callId/acknowledge')
  @HttpCode(HttpStatus.OK)
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_MANAGE)
  @ApiOperation({ summary: 'Acknowledge an open waiter call' })
  @ApiOkResponse({ description: 'Waiter call acknowledged' })
  acknowledgeWaiterCall(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('callId', ParseUUIDPipe) callId: string,
    @Req() req: Request,
  ) {
    return this.tablesService.acknowledgeWaiterCall(
      tenant,
      callId,
      actorUserId,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Post('branches/:branchId/waiter-calls/:callId/resolve')
  @HttpCode(HttpStatus.OK)
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.TABLE_MANAGE)
  @ApiOperation({ summary: 'Resolve a waiter assistance call' })
  @ApiOkResponse({ description: 'Waiter call resolved' })
  resolveWaiterCall(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('callId', ParseUUIDPipe) callId: string,
    @Req() req: Request,
  ) {
    return this.tablesService.resolveWaiterCall(
      tenant,
      callId,
      actorUserId,
      req.ip,
    );
  }
}
