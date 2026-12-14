import { describe, expect, it } from 'vitest';
import { BranchRole, TenantRole } from '../../generated/prisma/enums.js';
import {
  BRANCH_ROLE_PERMISSIONS,
  Permission,
  resolveEffectivePermissions,
  TENANT_ROLE_PERMISSIONS,
} from './permissions.js';

describe('RBAC permissions', () => {
  it('grants OWNER all tenant permissions including RESTAURANT_DELETE', () => {
    expect(TENANT_ROLE_PERMISSIONS[TenantRole.OWNER].has(Permission.RESTAURANT_DELETE)).toBe(true);
    expect(TENANT_ROLE_PERMISSIONS[TenantRole.OWNER].has(Permission.MEMBERSHIP_MANAGE)).toBe(true);
  });

  it('denies RESTAURANT_ADMIN destructive RESTAURANT_DELETE permission', () => {
    expect(
      TENANT_ROLE_PERMISSIONS[TenantRole.RESTAURANT_ADMIN].has(Permission.RESTAURANT_DELETE),
    ).toBe(false);
    expect(
      TENANT_ROLE_PERMISSIONS[TenantRole.RESTAURANT_ADMIN].has(Permission.MEMBERSHIP_MANAGE),
    ).toBe(true);
  });

  it('restricts branch roles to their operational domain', () => {
    expect(BRANCH_ROLE_PERMISSIONS[BranchRole.WAITER].has(Permission.ORDER_CREATE)).toBe(true);
    expect(BRANCH_ROLE_PERMISSIONS[BranchRole.WAITER].has(Permission.BILLING_MANAGE)).toBe(false);
    expect(BRANCH_ROLE_PERMISSIONS[BranchRole.KITCHEN].has(Permission.KITCHEN_UPDATE)).toBe(true);
    expect(BRANCH_ROLE_PERMISSIONS[BranchRole.KITCHEN].has(Permission.MEMBERSHIP_READ)).toBe(false);
    expect(BRANCH_ROLE_PERMISSIONS[BranchRole.CASHIER].has(Permission.BILLING_MANAGE)).toBe(true);
  });

  it('combines tenant and branch permissions in resolveEffectivePermissions', () => {
    const effective = resolveEffectivePermissions(null, BranchRole.BRANCH_MANAGER);
    expect(effective.has(Permission.MEMBERSHIP_READ)).toBe(true);
    expect(effective.has(Permission.MEMBERSHIP_MANAGE)).toBe(false);
  });
});
