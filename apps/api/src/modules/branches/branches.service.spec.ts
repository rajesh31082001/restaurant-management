import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BranchRole, TenantRole } from '../../generated/prisma/enums.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { BranchesService } from './branches.service.js';

describe('BranchesService', () => {
  let prisma: {
    branch: {
      findMany: ReturnType<typeof vi.fn>;
    };
  };
  let auditService: { record: ReturnType<typeof vi.fn> };
  let service: BranchesService;

  beforeEach(() => {
    prisma = {
      branch: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    auditService = { record: vi.fn().mockResolvedValue(undefined) };
    service = new BranchesService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  it('queries all restaurant branches for OWNER without branchMembership filter', async () => {
    const ownerTenant: TenantContext = {
      restaurantId: 'rest-1',
      membershipId: 'mem-1',
      tenantRole: TenantRole.OWNER,
      branchRole: null,
      permissions: new Set(),
    };

    await service.listBranches(ownerTenant, {});

    expect(prisma.branch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { restaurantId: 'rest-1' },
      }),
    );
  });

  it('filters branches to allowedBranchIds for branch-scoped staff', async () => {
    const managerTenant: TenantContext = {
      restaurantId: 'rest-1',
      membershipId: 'mem-mgr',
      allowedBranchIds: ['br-1'],
      tenantRole: null,
      branchRole: BranchRole.BRANCH_MANAGER,
      permissions: new Set(),
    };

    await service.listBranches(managerTenant, {});

    expect(prisma.branch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          restaurantId: 'rest-1',
          id: { in: ['br-1'] },
        },
      }),
    );
  });

  it('rejects duplicate dayOfWeek or identical openTime/closeTime in operatingHours', async () => {
    const ownerTenant: TenantContext = {
      restaurantId: 'rest-1',
      membershipId: 'mem-1',
      tenantRole: TenantRole.OWNER,
      branchRole: null,
      permissions: new Set(),
    };

    await expect(
      service.createBranch(ownerTenant, 'user-1', {
        name: 'Branch 1',
        code: 'BR1',
        operatingHours: [
          { dayOfWeek: 1, isClosed: false, openTime: '09:00', closeTime: '22:00' },
          { dayOfWeek: 1, isClosed: true },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createBranch(ownerTenant, 'user-1', {
        name: 'Branch 1',
        code: 'BR1',
        operatingHours: [
          { dayOfWeek: 2, isClosed: false, openTime: '09:00', closeTime: '09:00' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
