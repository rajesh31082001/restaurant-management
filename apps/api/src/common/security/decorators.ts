import {
  createParamDecorator,
  SetMetadata,
  type ExecutionContext,
} from '@nestjs/common';
import type {
  AuthenticatedRequest,
  AuthenticatedUser,
  TenantContext,
} from './auth-types.js';
import type { Permission } from './permissions.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const REQUIRE_PLATFORM_ADMIN_KEY = 'requirePlatformAdmin';
export const REQUIRED_PERMISSIONS_KEY = 'requiredPermissions';
export const TENANT_SCOPE_KEY = 'tenantScope';

export interface TenantScopeOptions {
  restaurantParam?: string;
  branchParam?: string;
  allowHeaderFallback?: boolean;
  /**
   * Allows branch-assigned staff (without a tenant-level role) to access a
   * restaurant-scoped listing endpoint that filters results by `tenant.allowedBranchIds`.
   */
  allowBranchScopedAccess?: boolean;
}

/** Marks a route or controller as publicly accessible without JWT authentication. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Restricts a route or controller to platform administrators. */
export const RequirePlatformAdmin = () =>
  SetMetadata(REQUIRE_PLATFORM_ADMIN_KEY, true);

/** Specifies the RBAC permissions required for a tenant or branch route. */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

/** Configures how tenant/branch scope is resolved for a route or controller. */
export const TenantScope = (options: TenantScopeOptions) =>
  SetMetadata(TENANT_SCOPE_KEY, options);

/** Extracts the authenticated user (or a single property) from the request. */
export const CurrentUser = createParamDecorator(
  (property: keyof AuthenticatedUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user) {
      return undefined;
    }
    return property ? user[property] : user;
  },
);

/** Extracts the validated tenant/branch authorization context from the request. */
export const CurrentTenant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): TenantContext | undefined => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.tenantContext;
  },
);
