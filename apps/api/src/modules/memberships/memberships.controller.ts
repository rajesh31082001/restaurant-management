import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type {
  AuthenticatedUser,
  TenantContext,
} from '../../common/security/auth-types.js';
import {
  CurrentTenant,
  CurrentUser,
  Public,
  RequirePermissions,
  TenantScope,
} from '../../common/security/decorators.js';
import { Permission } from '../../common/security/permissions.js';
import {
  AcceptInvitationDto,
  AcceptInvitationWithSignupDto,
  AddRestaurantMemberDto,
  CreateStaffAccountDto,
  CreateStaffInvitationDto,
  UpdateMembershipDto,
  UpsertBranchMembershipDto,
} from './dto/memberships.dto.js';
import { MembershipsService } from './memberships.service.js';

@ApiTags('Memberships & Staff Access')
@Controller()
export class MembershipsController {
  constructor(private readonly membershipsService: MembershipsService) {}

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/context')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.RESTAURANT_READ)
  @ApiOperation({ summary: 'Get authenticated tenant context and permissions' })
  @ApiOkResponse({ description: 'Validated tenant context' })
  getTenantContext(@CurrentTenant() tenant: TenantContext) {
    return this.membershipsService.getTenantContextSummary(tenant);
  }

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/rbac/roles')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MEMBERSHIP_READ)
  @ApiOperation({
    summary: 'List RBAC roles, permission catalog, and caller effective permissions',
  })
  @ApiOkResponse({ description: 'Role-permission catalog' })
  getRbacRolesCatalog(@CurrentTenant() tenant: TenantContext) {
    return this.membershipsService.getRbacRolesCatalog(tenant);
  }

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/memberships')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MEMBERSHIP_READ)
  @ApiOperation({ summary: 'List memberships for a restaurant' })
  @ApiOkResponse({ description: 'Restaurant memberships' })
  listRestaurantMemberships(@CurrentTenant() tenant: TenantContext) {
    return this.membershipsService.listRestaurantMemberships(
      tenant.restaurantId,
    );
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/memberships')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MEMBERSHIP_MANAGE)
  @ApiOperation({ summary: 'Add an existing user to the restaurant' })
  @ApiCreatedResponse({ description: 'Membership created' })
  addMember(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: AddRestaurantMemberDto,
    @Req() req: Request,
  ) {
    return this.membershipsService.addMember(tenant, actorUserId, dto, req.ip);
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/staff')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MEMBERSHIP_MANAGE)
  @ApiOperation({
    summary:
      'Directly provision a new staff account (Branch Admin, Waiter, Kitchen, Cashier, etc.) with login credentials',
  })
  @ApiCreatedResponse({ description: 'Staff account and membership created' })
  createStaffAccount(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateStaffAccountDto,
    @Req() req: Request,
  ) {
    return this.membershipsService.createStaffAccount(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Patch('restaurants/:restaurantId/memberships/:membershipId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MEMBERSHIP_MANAGE)
  @ApiOperation({ summary: 'Update a restaurant membership role or status' })
  @ApiOkResponse({ description: 'Membership updated' })
  updateMembership(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Body() dto: UpdateMembershipDto,
    @Req() req: Request,
  ) {
    return this.membershipsService.updateMembership(
      tenant,
      actorUserId,
      membershipId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Delete('restaurants/:restaurantId/memberships/:membershipId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MEMBERSHIP_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove a staff member from the restaurant and deactivate all branch assignments',
  })
  @ApiNoContentResponse({ description: 'Staff member removed' })
  async removeMember(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() req: Request,
  ) {
    await this.membershipsService.removeMember(
      tenant,
      actorUserId,
      membershipId,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Put('restaurants/:restaurantId/memberships/:membershipId/branches/:branchId')
  @TenantScope({ restaurantParam: 'restaurantId', branchParam: 'branchId' })
  @RequirePermissions(Permission.MEMBERSHIP_MANAGE)
  @ApiOperation({ summary: 'Assign or update a branch role for a member' })
  @ApiOkResponse({ description: 'Branch membership upserted' })
  upsertBranchMembership(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: UpsertBranchMembershipDto,
    @Req() req: Request,
  ) {
    return this.membershipsService.upsertBranchMembership(
      tenant,
      actorUserId,
      membershipId,
      branchId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Delete('restaurants/:restaurantId/memberships/:membershipId/branches/:branchId')
  @TenantScope({ restaurantParam: 'restaurantId', branchParam: 'branchId' })
  @RequirePermissions(Permission.MEMBERSHIP_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Deactivate a staff member branch assignment' })
  @ApiNoContentResponse({ description: 'Branch assignment deactivated' })
  async deactivateBranchMembership(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.membershipsService.deactivateBranchMembership(
      tenant,
      actorUserId,
      membershipId,
      branchId,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Post('restaurants/:restaurantId/invitations')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MEMBERSHIP_MANAGE)
  @ApiOperation({ summary: 'Invite staff by email to a restaurant and branches' })
  @ApiCreatedResponse({ description: 'Staff invitation created' })
  createInvitation(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Body() dto: CreateStaffInvitationDto,
    @Req() req: Request,
  ) {
    return this.membershipsService.createInvitation(
      tenant,
      actorUserId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Get('restaurants/:restaurantId/invitations')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MEMBERSHIP_READ)
  @ApiOperation({ summary: 'List staff invitations for a restaurant' })
  @ApiOkResponse({ description: 'Restaurant staff invitations' })
  listInvitations(@CurrentTenant() tenant: TenantContext) {
    return this.membershipsService.listInvitations(tenant.restaurantId);
  }

  @ApiBearerAuth()
  @Delete('restaurants/:restaurantId/invitations/:invitationId')
  @TenantScope({ restaurantParam: 'restaurantId' })
  @RequirePermissions(Permission.MEMBERSHIP_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a pending staff invitation' })
  @ApiNoContentResponse({ description: 'Invitation revoked' })
  async revokeInvitation(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser('id') actorUserId: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.membershipsService.revokeInvitation(
      tenant,
      actorUserId,
      invitationId,
      req.ip,
    );
  }

  @ApiBearerAuth()
  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Accept a staff invitation for the currently authenticated user',
  })
  @ApiOkResponse({ description: 'Invitation accepted and membership activated' })
  acceptInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AcceptInvitationDto,
    @Req() req: Request,
  ) {
    return this.membershipsService.acceptInvitationForCurrentUser(
      user,
      dto.token,
      req.ip,
    );
  }

  @Public()
  @Post('auth/accept-invitation')
  @ApiOperation({
    summary: 'Accept a staff invitation while creating a new user account',
  })
  @ApiCreatedResponse({
    description: 'User created, invitation accepted, and session issued',
  })
  acceptInvitationWithSignup(
    @Body() dto: AcceptInvitationWithSignupDto,
    @Req() req: Request,
  ) {
    return this.membershipsService.acceptInvitationWithSignup(dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @ApiBearerAuth()
  @Get('branches/:branchId/context')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.BRANCH_READ)
  @ApiOperation({ summary: 'Get authenticated branch context and permissions' })
  @ApiOkResponse({ description: 'Validated branch context' })
  getBranchContext(@CurrentTenant() tenant: TenantContext) {
    return this.membershipsService.getBranchContextSummary(tenant);
  }

  @ApiBearerAuth()
  @Get('branches/:branchId/memberships')
  @TenantScope({ branchParam: 'branchId' })
  @RequirePermissions(Permission.MEMBERSHIP_READ)
  @ApiOperation({ summary: 'List active staff memberships for a branch' })
  @ApiOkResponse({ description: 'Branch staff memberships' })
  listBranchMemberships(@CurrentTenant() tenant: TenantContext) {
    return this.membershipsService.listBranchMemberships(
      tenant.restaurantId,
      tenant.branchId!,
    );
  }
}
