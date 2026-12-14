import { BranchRole, TenantRole } from '../../generated/prisma/enums.js';

export enum Permission {
  // Platform-level
  PLATFORM_RESTAURANTS_READ = 'platform:restaurants:read',
  PLATFORM_RESTAURANTS_MANAGE = 'platform:restaurants:manage',
  PLATFORM_USERS_READ = 'platform:users:read',
  PLATFORM_AUDIT_READ = 'platform:audit:read',

  // Tenant / Restaurant-level
  RESTAURANT_READ = 'restaurant:read',
  RESTAURANT_UPDATE = 'restaurant:update',
  RESTAURANT_DELETE = 'restaurant:delete',
  BRANCH_CREATE = 'branch:create',
  BRANCH_READ = 'branch:read',
  BRANCH_UPDATE = 'branch:update',
  MEMBERSHIP_READ = 'membership:read',
  MEMBERSHIP_MANAGE = 'membership:manage',
  AUDIT_READ = 'audit:read',

  // Branch operational
  MENU_READ = 'menu:read',
  MENU_MANAGE = 'menu:manage',
  TABLE_READ = 'table:read',
  TABLE_MANAGE = 'table:manage',
  ORDER_CREATE = 'order:create',
  ORDER_READ = 'order:read',
  ORDER_MANAGE = 'order:manage',
  KITCHEN_READ = 'kitchen:read',
  KITCHEN_UPDATE = 'kitchen:update',
  BILLING_READ = 'billing:read',
  BILLING_MANAGE = 'billing:manage',
  INVENTORY_READ = 'inventory:read',
  INVENTORY_MANAGE = 'inventory:manage',
  REPORT_READ = 'report:read',
}

const ALL_TENANT_OPERATIONAL_PERMISSIONS: readonly Permission[] = [
  Permission.RESTAURANT_READ,
  Permission.RESTAURANT_UPDATE,
  Permission.BRANCH_CREATE,
  Permission.BRANCH_READ,
  Permission.BRANCH_UPDATE,
  Permission.MEMBERSHIP_READ,
  Permission.MEMBERSHIP_MANAGE,
  Permission.AUDIT_READ,
  Permission.MENU_READ,
  Permission.MENU_MANAGE,
  Permission.TABLE_READ,
  Permission.TABLE_MANAGE,
  Permission.ORDER_CREATE,
  Permission.ORDER_READ,
  Permission.ORDER_MANAGE,
  Permission.KITCHEN_READ,
  Permission.KITCHEN_UPDATE,
  Permission.BILLING_READ,
  Permission.BILLING_MANAGE,
  Permission.INVENTORY_READ,
  Permission.INVENTORY_MANAGE,
  Permission.REPORT_READ,
];

export const TENANT_ROLE_PERMISSIONS: Record<
  TenantRole,
  ReadonlySet<Permission>
> = {
  [TenantRole.OWNER]: new Set<Permission>([
    ...ALL_TENANT_OPERATIONAL_PERMISSIONS,
    Permission.RESTAURANT_DELETE,
  ]),
  [TenantRole.RESTAURANT_ADMIN]: new Set<Permission>(
    ALL_TENANT_OPERATIONAL_PERMISSIONS,
  ),
};

export const BRANCH_ROLE_PERMISSIONS: Record<
  BranchRole,
  ReadonlySet<Permission>
> = {
  [BranchRole.BRANCH_MANAGER]: new Set<Permission>([
    Permission.RESTAURANT_READ,
    Permission.BRANCH_READ,
    Permission.BRANCH_UPDATE,
    Permission.MEMBERSHIP_READ,
    Permission.MENU_READ,
    Permission.MENU_MANAGE,
    Permission.TABLE_READ,
    Permission.TABLE_MANAGE,
    Permission.ORDER_CREATE,
    Permission.ORDER_READ,
    Permission.ORDER_MANAGE,
    Permission.KITCHEN_READ,
    Permission.KITCHEN_UPDATE,
    Permission.BILLING_READ,
    Permission.BILLING_MANAGE,
    Permission.INVENTORY_READ,
    Permission.INVENTORY_MANAGE,
    Permission.REPORT_READ,
  ]),
  [BranchRole.CASHIER]: new Set<Permission>([
    Permission.RESTAURANT_READ,
    Permission.BRANCH_READ,
    Permission.TABLE_READ,
    Permission.ORDER_READ,
    Permission.BILLING_READ,
    Permission.BILLING_MANAGE,
  ]),
  [BranchRole.WAITER]: new Set<Permission>([
    Permission.RESTAURANT_READ,
    Permission.BRANCH_READ,
    Permission.MENU_READ,
    Permission.TABLE_READ,
    Permission.TABLE_MANAGE,
    Permission.ORDER_CREATE,
    Permission.ORDER_READ,
    Permission.ORDER_MANAGE,
  ]),
  [BranchRole.KITCHEN]: new Set<Permission>([
    Permission.RESTAURANT_READ,
    Permission.BRANCH_READ,
    Permission.MENU_READ,
    Permission.ORDER_READ,
    Permission.KITCHEN_READ,
    Permission.KITCHEN_UPDATE,
  ]),
  [BranchRole.INVENTORY_MANAGER]: new Set<Permission>([
    Permission.RESTAURANT_READ,
    Permission.BRANCH_READ,
    Permission.INVENTORY_READ,
    Permission.INVENTORY_MANAGE,
  ]),
};

export function resolveEffectivePermissions(
  tenantRole: TenantRole | null | undefined,
  branchRole: BranchRole | null | undefined,
): Set<Permission> {
  const effective = new Set<Permission>();

  if (tenantRole) {
    for (const permission of TENANT_ROLE_PERMISSIONS[tenantRole]) {
      effective.add(permission);
    }
  }

  if (branchRole) {
    for (const permission of BRANCH_ROLE_PERMISSIONS[branchRole]) {
      effective.add(permission);
    }
  }

  return effective;
}
