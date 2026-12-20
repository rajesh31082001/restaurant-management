import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
import {
  MembershipStatus,
  TenantRole,
} from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../../database/prisma.service.js';
import type { AuthenticatedRequest } from '../auth-types.js';
import {
  IS_PUBLIC_KEY,
  REQUIRED_PERMISSIONS_KEY,
  TENANT_SCOPE_KEY,
  type TenantScopeOptions,
} from '../decorators.js';
import {
  BRANCH_ROLE_PERMISSIONS,
  resolveEffectivePermissions,
  type Permission,
} from '../permissions.js';

@Injectable()
export class TenantAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredPermissions =
      this.reflector.getAllAndOverride<Permission[]>(
        REQUIRED_PERMISSIONS_KEY,
        [context.getHandler(), context.getClass()],
      ) ?? [];
    const scopeOptions = this.reflector.getAllAndOverride<TenantScopeOptions>(
      TENANT_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredPermissions.length === 0 && !scopeOptions) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException('Authenticated user is required');
    }

    const { restaurantId: rawRestaurantId, branchId: rawBranchId } =
      this.extractScopeIds(request, scopeOptions);

    if (rawRestaurantId && !isUUID(rawRestaurantId)) {
      throw new BadRequestException('Invalid restaurantId UUID');
    }
    if (rawBranchId && !isUUID(rawBranchId)) {
      throw new BadRequestException('Invalid branchId UUID');
    }

    let resolvedRestaurantId = rawRestaurantId;

    if (rawBranchId) {
      const branch = await this.prisma.branch.findUnique({
        where: { id: rawBranchId },
        select: { id: true, restaurantId: true },
      });
      if (!branch) {
        throw new NotFoundException('Branch not found');
      }
      if (rawRestaurantId && branch.restaurantId !== rawRestaurantId) {
        throw new ForbiddenException(
          'Branch does not belong to the requested restaurant',
        );
      }
      resolvedRestaurantId = branch.restaurantId;
    }

    if (!resolvedRestaurantId) {
      throw new ForbiddenException('Restaurant context is required');
    }

    if (user.isPlatformAdmin) {
      const restaurant = await this.prisma.restaurant.findUnique({
        where: { id: resolvedRestaurantId },
        select: { id: true },
      });
      if (!restaurant) {
        throw new NotFoundException('Restaurant not found');
      }

      const platformPermissions = resolveEffectivePermissions(
        TenantRole.OWNER,
        null,
      );
      const hasAllPermissions = requiredPermissions.every((permission) =>
        platformPermissions.has(permission),
      );
      if (!hasAllPermissions) {
        throw new ForbiddenException('Insufficient permissions');
      }

      request.tenantContext = {
        restaurantId: resolvedRestaurantId,
        ...(rawBranchId ? { branchId: rawBranchId } : {}),
        membershipId: 'PLATFORM_ADMIN',
        tenantRole: TenantRole.OWNER,
        branchRole: null,
        permissions: platformPermissions,
      };

      return true;
    }

    const shouldLoadActiveBranchMemberships =
      Boolean(rawBranchId) || Boolean(scopeOptions?.allowBranchScopedAccess);

    const membership = await this.prisma.membership.findUnique({
      where: {
        restaurantId_userId: {
          restaurantId: resolvedRestaurantId,
          userId: user.id,
        },
      },
      select: {
        id: true,
        role: true,
        status: true,
        branchMemberships: shouldLoadActiveBranchMemberships
          ? {
              where: rawBranchId
                ? { branchId: rawBranchId, isActive: true }
                : { isActive: true },
              select: { branchId: true, role: true },
            }
          : false,
      },
    });

    if (!membership || membership.status !== MembershipStatus.ACTIVE) {
      throw new ForbiddenException('Access to this restaurant is denied');
    }

    const isTenantWideAdmin =
      membership.role === TenantRole.OWNER ||
      membership.role === TenantRole.RESTAURANT_ADMIN;

    let branchRole = null;
    let allowedBranchIds: string[] | undefined;
    let effectivePermissions = resolveEffectivePermissions(
      membership.role,
      null,
    );

    if (rawBranchId && !isTenantWideAdmin) {
      const branchMembership = Array.isArray(membership.branchMemberships)
        ? membership.branchMemberships[0]
        : undefined;
      if (!branchMembership) {
        throw new ForbiddenException('Access to this branch is denied');
      }
      branchRole = branchMembership.role;
      effectivePermissions = resolveEffectivePermissions(
        membership.role,
        branchRole,
      );
    } else if (
      !rawBranchId &&
      !isTenantWideAdmin &&
      scopeOptions?.allowBranchScopedAccess
    ) {
      const activeBranches = Array.isArray(membership.branchMemberships)
        ? membership.branchMemberships
        : [];
      const matchingBranches = activeBranches.filter((bm) =>
        requiredPermissions.every((perm) =>
          BRANCH_ROLE_PERMISSIONS[bm.role].has(perm),
        ),
      );
      if (matchingBranches.length === 0) {
        throw new ForbiddenException('Insufficient permissions');
      }
      allowedBranchIds = matchingBranches.map((bm) => bm.branchId);
      for (const bm of matchingBranches) {
        for (const perm of BRANCH_ROLE_PERMISSIONS[bm.role]) {
          effectivePermissions.add(perm);
        }
      }
    }

    const hasAllPermissions = requiredPermissions.every((permission) =>
      effectivePermissions.has(permission),
    );
    if (!hasAllPermissions) {
      throw new ForbiddenException('Insufficient permissions');
    }

    request.tenantContext = {
      restaurantId: resolvedRestaurantId,
      ...(rawBranchId ? { branchId: rawBranchId } : {}),
      ...(allowedBranchIds ? { allowedBranchIds } : {}),
      membershipId: membership.id,
      tenantRole: membership.role,
      branchRole,
      permissions: effectivePermissions,
    };

    return true;
  }

  private extractScopeIds(
    request: AuthenticatedRequest,
    scopeOptions?: TenantScopeOptions,
  ): { restaurantId?: string; branchId?: string } {
    const restaurantParam = scopeOptions?.restaurantParam ?? 'restaurantId';
    const branchParam = scopeOptions?.branchParam ?? 'branchId';

    const params = request.params as Record<string, string | undefined>;
    let restaurantId = params?.[restaurantParam];
    let branchId = params?.[branchParam];

    if (scopeOptions?.allowHeaderFallback) {
      if (!restaurantId) {
        const headerVal = request.headers['x-restaurant-id'];
        if (typeof headerVal === 'string') {
          restaurantId = headerVal;
        }
      }
      if (!branchId) {
        const headerVal = request.headers['x-branch-id'];
        if (typeof headerVal === 'string') {
          branchId = headerVal;
        }
      }
    }

    return { restaurantId, branchId };
  }
}
