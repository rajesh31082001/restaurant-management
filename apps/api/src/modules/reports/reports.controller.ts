import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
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
import {
  ReportsFilterQueryDto,
  RunDailySummaryDto,
} from './dto/reports.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('Owner Dashboard & Reports')
@ApiBearerAuth()
@Controller()
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  // --------------------------------
  // RESTAURANT-WIDE REPORTS (OWNER / RESTAURANT_ADMIN)
  // --------------------------------

  @Get('restaurants/:restaurantId/reports/dashboard')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({
    summary:
      'Get centralized owner dashboard KPIs across all branches (or filtered branch)',
  })
  @ApiOkResponse({ description: 'Owner analytics dashboard payload' })
  getRestaurantDashboard(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ReportsFilterQueryDto,
  ) {
    return this.reportsService.getDashboard(tenant, query);
  }

  @Get('restaurants/:restaurantId/reports/sales')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({
    summary:
      'Get detailed sales, item, category, branch, payment, GST, refund & inventory reports',
  })
  @ApiOkResponse({ description: 'Filtered analytical report bundle' })
  getRestaurantDetailedReports(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ReportsFilterQueryDto,
  ) {
    return this.reportsService.getDetailedReports(tenant, query);
  }

  @Get('restaurants/:restaurantId/reports/export/xlsx')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiProduces(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiOperation({
    summary:
      'Download multi-sheet Excel (.xlsx) report workbook (Sales, Orders, Items, Payments & GST, Inventory, Customers)',
  })
  async downloadRestaurantExcelReport(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Query() query: ReportsFilterQueryDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.reportsService.exportExcelWorkbook(
      tenant,
      actorUserId,
      query,
      req.ip,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.fileName}"`,
    );
    res.send(result.buffer);
  }

  @Get('restaurants/:restaurantId/reports/exports')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({ summary: 'List Excel workbook export audit logs' })
  @ApiOkResponse({ description: 'Export logs' })
  listRestaurantExportLogs(@CurrentTenant() tenant: TenantContext) {
    return this.reportsService.listExportLogs(tenant);
  }

  @Get('restaurants/:restaurantId/reports/daily-summaries')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({ summary: 'List stored 11 PM daily sales summaries' })
  @ApiOkResponse({ description: 'Daily sales summary records' })
  listRestaurantDailySummaries(@CurrentTenant() tenant: TenantContext) {
    return this.reportsService.listDailySummaries(tenant);
  }

  // --------------------------------
  // BRANCH-SCOPED REPORTS (BRANCH_MANAGER / OWNER)
  // --------------------------------

  @Get('branches/:branchId/reports/dashboard')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({ summary: 'Get branch-scoped dashboard KPIs' })
  @ApiOkResponse({ description: 'Branch analytics dashboard payload' })
  getBranchDashboard(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ReportsFilterQueryDto,
  ) {
    return this.reportsService.getDashboard(tenant, query);
  }

  @Get('branches/:branchId/reports/sales')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({ summary: 'Get branch-scoped analytical reports' })
  @ApiOkResponse({ description: 'Branch report bundle' })
  getBranchDetailedReports(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ReportsFilterQueryDto,
  ) {
    return this.reportsService.getDetailedReports(tenant, query);
  }

  @Get('branches/:branchId/reports/export/xlsx')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiProduces(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiOperation({ summary: 'Download branch-scoped Excel (.xlsx) report workbook' })
  async downloadBranchExcelReport(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Query() query: ReportsFilterQueryDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.reportsService.exportExcelWorkbook(
      tenant,
      actorUserId,
      query,
      req.ip,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.fileName}"`,
    );
    res.send(result.buffer);
  }

  @Get('branches/:branchId/reports/daily-summaries')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.REPORT_READ)
  @ApiOperation({ summary: 'List branch daily sales summaries' })
  @ApiOkResponse({ description: 'Branch daily sales summaries' })
  listBranchDailySummaries(@CurrentTenant() tenant: TenantContext) {
    return this.reportsService.listDailySummaries(tenant);
  }

  @Post('branches/:branchId/reports/daily-summary/run')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.REPORT_READ)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Generate/persist daily closing summary in branch timezone and dispatch owner notification if enabled',
  })
  runBranchDailySummary(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: RunDailySummaryDto,
    @Req() req: Request,
  ) {
    return this.reportsService.runBranchDailySummary(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }
}
