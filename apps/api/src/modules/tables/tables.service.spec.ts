import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  BranchStatus,
  RestaurantStatus,
  TableStatus,
} from '../../generated/prisma/enums.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { TablesService } from './tables.service.js';

function makeQrRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'qr-1',
    isActive: true,
    expiresAt: null,
    revokedAt: null,
    table: {
      id: 'table-1',
      tableNumber: 'T-01',
      label: 'Corner',
      capacity: 4,
      floorArea: 'Main',
      status: TableStatus.AVAILABLE,
      isActive: true,
      sessions: [],
      branch: {
        id: 'branch-1',
        name: 'Main Branch',
        code: 'MAIN',
        timezone: 'Asia/Kolkata',
        status: BranchStatus.ACTIVE,
        restaurant: {
          id: 'rest-1',
          name: 'Spice Garden',
          slug: 'spice-garden',
          logoUrl: null,
          status: RestaurantStatus.ACTIVE,
          settings: {
            currency: 'INR',
            taxInclusivePrices: false,
            allowOnlineOrders: true,
            allowCashPayments: true,
          },
        },
      },
    },
    ...overrides,
  };
}

describe('TablesService', () => {
  let prisma: {
    tableQrToken: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    restaurantTable: {
      findFirst: ReturnType<typeof vi.fn>;
    };
  };
  let config: { get: ReturnType<typeof vi.fn> };
  let auditService: { record: ReturnType<typeof vi.fn> };
  let service: TablesService;

  beforeEach(() => {
    prisma = {
      tableQrToken: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
      restaurantTable: {
        findFirst: vi.fn(),
      },
    };
    config = { get: vi.fn().mockReturnValue('http://localhost:5173') };
    auditService = { record: vi.fn() };
    service = new TablesService(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService,
      auditService as unknown as AuditService,
    );
  });

  it('rejects short, deactivated, revoked, and expired QR tokens', async () => {
    await expect(service.resolveQrToken('short')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    prisma.tableQrToken.findUnique.mockResolvedValueOnce(
      makeQrRecord({ isActive: false }),
    );
    await expect(
      service.resolveQrToken('tq_valid_length_deactivated_token'),
    ).rejects.toBeInstanceOf(NotFoundException);

    prisma.tableQrToken.findUnique.mockResolvedValueOnce(
      makeQrRecord({ revokedAt: new Date() }),
    );
    await expect(
      service.resolveQrToken('tq_valid_length_revoked_token_123'),
    ).rejects.toBeInstanceOf(NotFoundException);

    prisma.tableQrToken.findUnique.mockResolvedValueOnce(
      makeQrRecord({ expiresAt: new Date(Date.now() - 60_000) }),
    );
    await expect(
      service.resolveQrToken('tq_valid_length_expired_token_123'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects QR tokens for inactive branch or out-of-service table', async () => {
    const inactiveBranchRecord = makeQrRecord();
    inactiveBranchRecord.table.branch.status = BranchStatus.INACTIVE;
    prisma.tableQrToken.findUnique.mockResolvedValueOnce(inactiveBranchRecord);

    await expect(
      service.resolveQrToken('tq_valid_length_inactive_branch_1'),
    ).rejects.toBeInstanceOf(NotFoundException);

    const oosTableRecord = makeQrRecord();
    oosTableRecord.table.status = TableStatus.OUT_OF_SERVICE;
    prisma.tableQrToken.findUnique.mockResolvedValueOnce(oosTableRecord);

    await expect(
      service.resolveQrToken('tq_valid_length_oos_table_token_1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('renders printable SVG and PNG QR codes', async () => {
    prisma.restaurantTable.findFirst.mockResolvedValue({
      id: 'table-1',
      tableNumber: 'T-01',
    });
    prisma.tableQrToken.findFirst.mockResolvedValue({
      id: 'qr-1',
      token: 'tq_1234567890abcdef1234567890abcdef',
      expiresAt: null,
      createdAt: new Date(),
    });

    const tenant: TenantContext = {
      restaurantId: 'rest-1',
      branchId: 'branch-1',
      membershipId: 'mem-1',
      tenantRole: null,
      branchRole: null,
      permissions: new Set(),
    };

    const svg = await service.renderPrintableQr(tenant, 'table-1', 'svg');
    expect(svg.contentType).toContain('image/svg+xml');
    expect(typeof svg.body).toBe('string');
    expect(String(svg.body)).toContain('<svg');

    const png = await service.renderPrintableQr(tenant, 'table-1', 'png');
    expect(png.contentType).toBe('image/png');
    expect(Buffer.isBuffer(png.body)).toBe(true);
  });
});
