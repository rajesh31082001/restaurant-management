import {
  Body,
  Controller,
  Get,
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
  CreateBranchDto,
  ListBranchesQueryDto,
  UpdateBranchDto,
  UpdateBranchStatusDto,
} from './dto/branches.dto.js';
import { BranchesService } from './branches.service.js';

@ApiTags('Branches')
@ApiBearerAuth()
@Controller()
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Get('restaurants/:restaurantId/branches')
  @TenantScope({
    restaurantParam: 'restaurantId',
    allowBranchScopedAccess: true,
  })
  @RequirePermissions(Permission.BRANCH_READ)
  @ApiOperation({
    summary:
      'List branches in a restaurant (filtered to assigned branches for branch-level staff)',
  })
  @ApiOkResponse({ description: 'Accessible restaurant branches' })
  listBranches(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListBranchesQueryDto,
  ) {
    return this.branchesService.listBranches(tenant, query);
  }

  @Post('restaurants/:restaurantId/branches')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.BRANCH_CREATE)
  @ApiOperation({ summary: 'Create a new branch under a restaurant' })
  @ApiCreatedResponse({ description: 'Branch created' })
  createBranch(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateBranchDto,
    @Req() req: Request,
  ) {
    return this.branchesService.createBranch(tenant, actorUserId, dto, req.ip);
  }

  @Get('restaurants/:restaurantId/branches/:branchId')
  @TenantScope({ restaurantParam: 'restaurantId', branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_READ)
  @ApiOperation({ summary: 'Get branch details by restaurant and branch ID' })
  @ApiOkResponse({ description: 'Branch details' })
  getRestaurantBranch(@CurrentTenant() tenant: TenantContext) {
    return this.branchesService.getBranch(tenant);
  }

  @Patch('restaurants/:restaurantId/branches/:branchId')
  @TenantScope({ restaurantParam: 'restaurantId', branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({
    summary: 'Update branch profile, address, timezone, and operating hours',
  })
  @ApiOkResponse({ description: 'Branch updated' })
  updateRestaurantBranch(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: UpdateBranchDto,
    @Req() req: Request,
  ) {
    return this.branchesService.updateBranch(tenant, actorUserId, dto, req.ip);
  }

  @Patch('restaurants/:restaurantId/branches/:branchId/status')
  @TenantScope({ restaurantParam: 'restaurantId', branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({ summary: 'Activate, deactivate, or close a branch' })
  @ApiOkResponse({ description: 'Branch status updated' })
  updateRestaurantBranchStatus(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: UpdateBranchStatusDto,
    @Req() req: Request,
  ) {
    return this.branchesService.updateBranchStatus(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Get('branches/:branchId')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_READ)
  @ApiOperation({ summary: 'Get branch details by branch ID' })
  @ApiOkResponse({ description: 'Branch details' })
  getBranch(@CurrentTenant() tenant: TenantContext) {
    return this.branchesService.getBranch(tenant);
  }

  @Patch('branches/:branchId')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({ summary: 'Update assigned branch details' })
  @ApiOkResponse({ description: 'Branch updated' })
  updateBranch(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: UpdateBranchDto,
    @Req() req: Request,
  ) {
    return this.branchesService.updateBranch(tenant, actorUserId, dto, req.ip);
  }

  @Patch('branches/:branchId/status')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({ summary: 'Update assigned branch status' })
  @ApiOkResponse({ description: 'Branch status updated' })
  updateBranchStatus(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: UpdateBranchStatusDto,
    @Req() req: Request,
  ) {
    return this.branchesService.updateBranchStatus(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @Post('branches/:branchId/delivery-link/regenerate')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({
    summary: 'Regenerate the standalone public delivery link token for a branch',
  })
  @ApiOkResponse({ description: 'Delivery token regenerated' })
  regenerateDeliveryToken(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Req() req: Request,
  ) {
    return this.branchesService.regenerateDeliveryToken(
      tenant,
      actorUserId,
      req.ip,
    );
  }

  @Post('restaurants/:restaurantId/branches/:branchId/delivery-link/regenerate')
  @TenantScope({ restaurantParam: 'restaurantId', branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_UPDATE)
  @ApiOperation({
    summary: 'Regenerate the standalone public delivery link token for a branch',
  })
  @ApiOkResponse({ description: 'Delivery token regenerated' })
  regenerateRestaurantBranchDeliveryToken(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Req() req: Request,
  ) {
    return this.branchesService.regenerateDeliveryToken(
      tenant,
      actorUserId,
      req.ip,
    );
  }
}
