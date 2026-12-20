import {
  BadRequestException,
  ForbiddenException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  BranchRole,
  MembershipStatus,
  TenantRole,
} from '../../../generated/prisma/enums.js';
import type { PrismaService } from '../../../database/prisma.service.js';
import {
  IS_PUBLIC_KEY,
  REQUIRED_PERMISSIONS_KEY,
  TENANT_SCOPE_KEY,
} from '../decorators.js';
import { Permission } from '../permissions.js';
import { TenantAccessGuard } from './tenant-access.guard.js';

const RESTAURANT_A = '11111111-1111-4111-8111-111111111111';
const RESTAURANT_B = '22222222-2222-4222-8222-222222222222';
const BRANCH_A = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';

function createContext(
  params: Record<string, string> = {},
  user: Record<string, unknown> | undefined = { id: USER_ID },
) {
  const request: Record<string, unknown> = {
    params,
    headers: {},
    user,
  };
  const context = {
    getHandler: () => 'handler',
    getClass: () => 'class',
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('TenantAccessGuard', () => {
  let reflector: { getAllAndOverride: ReturnType<typeof vi.fn> };
  let prisma: {
    branch: { findUnique: ReturnType<typeof vi.fn> };
    membership: { findUnique: ReturnType<typeof vi.fn> };
    restaurant: { findUnique: ReturnType<typeof vi.fn> };
  };
  let guard: TenantAccessGuard;

  function mockMetadata({
    isPublic = false,
    permissions = [Permission.RESTAURANT_READ],
    scope = { restaurantParam: 'restaurantId' },
  }: {
    isPublic?: boolean;
    permissions?: Permission[];
    scope?: Record<string, unknown>;
  } = {}) {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === IS_PUBLIC_KEY) return isPublic;
      if (key === REQUIRED_PERMISSIONS_KEY) return permissions;
      if (key === TENANT_SCOPE_KEY) return scope;
      return undefined;
    });
  }

  beforeEach(() => {
    reflector = { getAllAndOverride: vi.fn() };
    prisma = {
      branch: { findUnique: vi.fn() },
      membership: { findUnique: vi.fn() },
      restaurant: { findUnique: vi.fn() },
    };
    guard = new TenantAccessGuard(
      reflector as unknown as Reflector,
      prisma as unknown as PrismaService,
    );
    mockMetadata();
  });

  it('rejects malformed UUIDs with BadRequestException', async () => {
    const { context } = createContext({ restaurantId: 'not-a-uuid' });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('blocks users without an active membership in the restaurant', async () => {
    prisma.membership.findUnique.mockResolvedValueOnce(null);
    const { context } = createContext({ restaurantId: RESTAURANT_A });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('blocks suspended memberships', async () => {
    prisma.membership.findUnique.mockResolvedValueOnce({
      id: 'mem-1',
      role: TenantRole.OWNER,
      status: MembershipStatus.SUSPENDED,
      branchMemberships: [],
    });
    const { context } = createContext({ restaurantId: RESTAURANT_A });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('blocks branchId that belongs to a different restaurant than restaurantId param', async () => {
    mockMetadata({
      permissions: [Permission.BRANCH_READ],
      scope: { restaurantParam: 'restaurantId', branchParam: 'branchId' },
    });
    prisma.branch.findUnique.mockResolvedValueOnce({
      id: BRANCH_A,
      restaurantId: RESTAURANT_B,
    });

    const { context } = createContext({
      restaurantId: RESTAURANT_A,
      branchId: BRANCH_A,
    });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('blocks branch staff lacking an active BranchMembership for the requested branch', async () => {
    mockMetadata({
      permissions: [Permission.BRANCH_READ],
      scope: { branchParam: 'branchId' },
    });
    prisma.branch.findUnique.mockResolvedValueOnce({
      id: BRANCH_A,
      restaurantId: RESTAURANT_A,
    });
    prisma.membership.findUnique.mockResolvedValueOnce({
      id: 'mem-1',
      role: null,
      status: MembershipStatus.ACTIVE,
      branchMemberships: [],
    });

    const { context } = createContext({ branchId: BRANCH_A });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('blocks branch role lacking the required permission', async () => {
    mockMetadata({
      permissions: [Permission.MEMBERSHIP_READ],
      scope: { branchParam: 'branchId' },
    });
    prisma.branch.findUnique.mockResolvedValueOnce({
      id: BRANCH_A,
      restaurantId: RESTAURANT_A,
    });
    prisma.membership.findUnique.mockResolvedValueOnce({
      id: 'mem-1',
      role: null,
      status: MembershipStatus.ACTIVE,
      branchMemberships: [{ role: BranchRole.WAITER }],
    });

    const { context } = createContext({ branchId: BRANCH_A });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('allows OWNER across any branch of their restaurant and sets tenantContext', async () => {
    mockMetadata({
      permissions: [Permission.MEMBERSHIP_MANAGE],
      scope: { branchParam: 'branchId' },
    });
    prisma.branch.findUnique.mockResolvedValueOnce({
      id: BRANCH_A,
      restaurantId: RESTAURANT_A,
    });
    prisma.membership.findUnique.mockResolvedValueOnce({
      id: 'mem-1',
      role: TenantRole.OWNER,
      status: MembershipStatus.ACTIVE,
      branchMemberships: [],
    });

    const { context, request } = createContext({ branchId: BRANCH_A });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.tenantContext).toMatchObject({
      restaurantId: RESTAURANT_A,
      branchId: BRANCH_A,
      membershipId: 'mem-1',
      tenantRole: TenantRole.OWNER,
      branchRole: null,
    });
  });

  it('populates allowedBranchIds for branch-scoped listing routes when allowBranchScopedAccess is enabled', async () => {
    mockMetadata({
      permissions: [Permission.BRANCH_READ],
      scope: { restaurantParam: 'restaurantId', allowBranchScopedAccess: true },
    });
    prisma.membership.findUnique.mockResolvedValueOnce({
      id: 'mem-2',
      role: null,
      status: MembershipStatus.ACTIVE,
      branchMemberships: [{ branchId: BRANCH_A, role: BranchRole.BRANCH_MANAGER }],
    });

    const { context, request } = createContext({ restaurantId: RESTAURANT_A });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.tenantContext).toMatchObject({
      restaurantId: RESTAURANT_A,
      allowedBranchIds: [BRANCH_A],
      membershipId: 'mem-2',
    });
  });

  it('allows platform admins across any restaurant branch without a local membership', async () => {
    mockMetadata({
      permissions: [Permission.BRANCH_CREATE],
      scope: { restaurantParam: 'restaurantId', branchParam: 'branchId' },
    });
    prisma.branch.findUnique.mockResolvedValueOnce({
      id: BRANCH_A,
      restaurantId: RESTAURANT_B,
    });
    prisma.restaurant.findUnique.mockResolvedValueOnce({ id: RESTAURANT_B });

    const { context, request } = createContext(
      { restaurantId: RESTAURANT_B, branchId: BRANCH_A },
      { id: USER_ID, isPlatformAdmin: true },
    );
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.tenantContext).toMatchObject({
      restaurantId: RESTAURANT_B,
      branchId: BRANCH_A,
      membershipId: 'PLATFORM_ADMIN',
      tenantRole: TenantRole.OWNER,
    });
  });
});
