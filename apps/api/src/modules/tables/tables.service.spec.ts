import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  BranchStatus,
  OrderStatus,
  RestaurantStatus,
  TableSessionStatus,
  TableStatus,
} from '../../generated/prisma/enums.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { Permission } from '../../common/security/permissions.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { KitchenGateway } from '../../gateways/kitchen.gateway.js';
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
    $transaction: ReturnType<typeof vi.fn>;
    tableQrToken: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    restaurantTable: {
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    tableSession: {
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    order: {
      findMany: ReturnType<typeof vi.fn>;
    };
    invoice: {
      findMany: ReturnType<typeof vi.fn>;
    };
    waiterCall: {
      updateMany: ReturnType<typeof vi.fn>;
    };
  };
  let config: { get: ReturnType<typeof vi.fn> };
  let auditService: { record: ReturnType<typeof vi.fn> };
  let kitchenGateway: {
    emitTableSessionUpdated: ReturnType<typeof vi.fn>;
    emitWaiterCallEvent: ReturnType<typeof vi.fn>;
  };
  let service: TablesService;

  beforeEach(() => {
    prisma = {
      $transaction: vi.fn((cb: (tx: unknown) => Promise<unknown>) =>
        cb(prisma),
      ),
      tableQrToken: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
      restaurantTable: {
        findFirst: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
      tableSession: {
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      order: {
        findMany: vi.fn(),
      },
      invoice: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      waiterCall: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    config = { get: vi.fn().mockReturnValue('http://localhost:5173') };
    auditService = { record: vi.fn() };
    kitchenGateway = {
      emitTableSessionUpdated: vi.fn(),
      emitWaiterCallEvent: vi.fn(),
    };
    service = new TablesService(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService,
      auditService as unknown as AuditService,
      kitchenGateway as unknown as KitchenGateway,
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

  it('blocks closing a table with unresolved orders unless billing-authorized force close is used', async () => {
    const waiterTenant: TenantContext = {
      restaurantId: 'rest-1',
      branchId: 'branch-1',
      membershipId: 'mem-waiter',
      tenantRole: null,
      branchRole: null,
      permissions: new Set([Permission.TABLE_READ, Permission.TABLE_MANAGE]),
    };

    prisma.tableSession.findFirst.mockResolvedValue({
      id: 'sess-1',
      tableId: 'table-1',
      status: TableSessionStatus.BILL_REQUESTED,
      notes: null,
    });
    prisma.order.findMany.mockResolvedValue([
      {
        id: 'ord-1',
        orderNumber: 'ORD-001',
        status: OrderStatus.SERVED,
        totalAmount: '320.00',
      },
    ]);

    await expect(
      service.closeTableSession(waiterTenant, 'sess-1', 'user-waiter', {}),
    ).rejects.toBeInstanceOf(ConflictException);

    await expect(
      service.closeTableSession(waiterTenant, 'sess-1', 'user-waiter', {
        force: true,
        forceReason: 'Trying override without billing permission',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const managerTenant: TenantContext = {
      ...waiterTenant,
      permissions: new Set([
        Permission.TABLE_READ,
        Permission.TABLE_MANAGE,
        Permission.BILLING_MANAGE,
      ]),
    };

    prisma.tableSession.update.mockResolvedValue({
      id: 'sess-1',
      branchId: 'branch-1',
      tableId: 'table-1',
      status: TableSessionStatus.CLOSED,
    });

    const forced = await service.closeTableSession(
      managerTenant,
      'sess-1',
      'user-manager',
      { force: true, forceReason: 'Customer settled at main counter' },
    );

    expect(forced.status).toBe(TableSessionStatus.CLOSED);
    expect(forced.forced).toBe(true);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'TABLE_SESSION_FORCE_CLOSED',
        entityId: 'sess-1',
      }),
      expect.anything(),
    );
    expect(kitchenGateway.emitTableSessionUpdated).toHaveBeenCalledTimes(1);
  });
});
