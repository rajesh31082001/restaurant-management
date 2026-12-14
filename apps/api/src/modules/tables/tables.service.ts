import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import QRCode from 'qrcode';
import {
  BranchStatus,
  Prisma,
  RestaurantStatus,
  TableSessionStatus,
  TableStatus,
} from '../../generated/prisma/client.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import type {
  CloseTableSessionDto,
  CreateTableDto,
  ListTableSessionsQueryDto,
  ListTablesQueryDto,
  OpenTableSessionDto,
  PublicOpenSessionDto,
  RegenerateQrDto,
  UpdateTableDto,
} from './dto/tables.dto.js';

const TABLE_SELECT = {
  id: true,
  restaurantId: true,
  branchId: true,
  tableNumber: true,
  label: true,
  capacity: true,
  floorArea: true,
  status: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  qrTokens: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      token: true,
      isActive: true,
      expiresAt: true,
      revokedAt: true,
      lastScannedAt: true,
      createdAt: true,
    },
  },
  sessions: {
    where: {
      status: { in: [TableSessionStatus.OPEN, TableSessionStatus.BILL_REQUESTED] },
    },
    take: 1,
    select: {
      id: true,
      status: true,
      guestCount: true,
      openedAt: true,
    },
  },
} satisfies Prisma.RestaurantTableSelect;

@Injectable()
export class TablesService {
  private readonly customerWebUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly auditService: AuditService,
  ) {
    this.customerWebUrl = (
      this.config.get<string>('CUSTOMER_WEB_URL') ?? 'http://localhost:5173'
    ).replace(/\/+$/, '');
  }

  // --------------------------------
  // TABLES CRUD
  // --------------------------------

  async listTables(tenant: TenantContext, query: ListTablesQueryDto) {
    const branchId = this.requireBranchId(tenant);
    const tables = await this.prisma.restaurantTable.findMany({
      where: {
        restaurantId: tenant.restaurantId,
        branchId,
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: [{ tableNumber: 'asc' }],
      select: TABLE_SELECT,
    });

    return tables.map((table) => this.serializeTable(table));
  }

  async createTable(
    tenant: TenantContext,
    actorUserId: string,
    dto: CreateTableDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    try {
      const createdId = await this.prisma.$transaction(async (tx) => {
        const table = await tx.restaurantTable.create({
          data: {
            restaurantId: tenant.restaurantId,
            branchId,
            tableNumber: dto.tableNumber.trim(),
            label: dto.label?.trim() || null,
            capacity: dto.capacity ?? 4,
            floorArea: dto.floorArea?.trim() || null,
            isActive: dto.isActive ?? true,
          },
          select: { id: true, tableNumber: true },
        });

        if (dto.generateQr !== false) {
          await tx.tableQrToken.create({
            data: {
              restaurantId: tenant.restaurantId,
              branchId,
              tableId: table.id,
              token: this.generateSecureToken(),
              isActive: true,
              createdByUserId: actorUserId,
            },
          });
        }

        await this.auditService.record(
          {
            restaurantId: tenant.restaurantId,
            branchId,
            actorUserId,
            action: 'TABLE_CREATED',
            entityType: 'RestaurantTable',
            entityId: table.id,
            metadata: { tableNumber: table.tableNumber },
            ipAddress,
          },
          tx,
        );

        return table.id;
      });

      return this.getTable(tenant, createdId);
    } catch (error) {
      this.handleUniqueError(
        error,
        'Table number already exists in this branch',
      );
    }
  }

  async getTable(tenant: TenantContext, tableId: string) {
    const branchId = this.requireBranchId(tenant);
    const table = await this.prisma.restaurantTable.findFirst({
      where: {
        id: tableId,
        branchId,
        restaurantId: tenant.restaurantId,
      },
      select: TABLE_SELECT,
    });

    if (!table) {
      throw new NotFoundException('Table not found in this branch');
    }

    return this.serializeTable(table);
  }

  async updateTable(
    tenant: TenantContext,
    tableId: string,
    actorUserId: string,
    dto: UpdateTableDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    try {
      await this.prisma.$transaction(async (tx) => {
        const existing = await tx.restaurantTable.findFirst({
          where: {
            id: tableId,
            branchId,
            restaurantId: tenant.restaurantId,
          },
          select: { id: true },
        });
        if (!existing) {
          throw new NotFoundException('Table not found in this branch');
        }

        await tx.restaurantTable.update({
          where: { id: tableId },
          data: {
            ...(dto.tableNumber !== undefined
              ? { tableNumber: dto.tableNumber.trim() }
              : {}),
            ...(dto.label !== undefined ? { label: dto.label.trim() } : {}),
            ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
            ...(dto.floorArea !== undefined
              ? { floorArea: dto.floorArea.trim() }
              : {}),
            ...(dto.status !== undefined ? { status: dto.status } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
        });

        await this.auditService.record(
          {
            restaurantId: tenant.restaurantId,
            branchId,
            actorUserId,
            action: 'TABLE_UPDATED',
            entityType: 'RestaurantTable',
            entityId: tableId,
            metadata: { updatedFields: Object.keys(dto) },
            ipAddress,
          },
          tx,
        );
      });

      return this.getTable(tenant, tableId);
    } catch (error) {
      this.handleUniqueError(
        error,
        'Table number already exists in this branch',
      );
    }
  }

  // --------------------------------
  // QR TOKEN MANAGEMENT & CODE GENERATION
  // --------------------------------

  async getActiveQrDetails(tenant: TenantContext, tableId: string) {
    const { table, activeToken } = await this.findActiveTableTokenOrThrow(
      tenant,
      tableId,
    );
    const qrUrl = this.buildQrTargetUrl(activeToken.token);
    const dataUrl = await QRCode.toDataURL(qrUrl, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
    });

    return {
      tableId: table.id,
      tableNumber: table.tableNumber,
      tokenId: activeToken.id,
      token: activeToken.token,
      qrUrl,
      dataUrl,
      expiresAt: activeToken.expiresAt,
      createdAt: activeToken.createdAt,
    };
  }

  async renderPrintableQr(
    tenant: TenantContext,
    tableId: string,
    format: 'png' | 'svg',
  ): Promise<{
    body: Buffer | string;
    contentType: string;
    filename: string;
  }> {
    const { table, activeToken } = await this.findActiveTableTokenOrThrow(
      tenant,
      tableId,
    );
    const qrUrl = this.buildQrTargetUrl(activeToken.token);
    const safeSlug = table.tableNumber.replace(/[^a-zA-Z0-9_-]/g, '_');

    if (format === 'svg') {
      const svg = await QRCode.toString(qrUrl, {
        type: 'svg',
        width: 512,
        margin: 2,
        errorCorrectionLevel: 'M',
      });
      return {
        body: svg,
        contentType: 'image/svg+xml; charset=utf-8',
        filename: `table-${safeSlug}-qr.svg`,
      };
    }

    const buffer = await QRCode.toBuffer(qrUrl, {
      type: 'png',
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
    });

    return {
      body: buffer,
      contentType: 'image/png',
      filename: `table-${safeSlug}-qr.png`,
    };
  }

  async regenerateQrToken(
    tenant: TenantContext,
    tableId: string,
    actorUserId: string,
    dto: RegenerateQrDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiresAt && expiresAt <= new Date()) {
      throw new BadRequestException('expiresAt must be in the future');
    }

    const table = await this.prisma.restaurantTable.findFirst({
      where: { id: tableId, branchId, restaurantId: tenant.restaurantId },
      select: { id: true, tableNumber: true },
    });
    if (!table) {
      throw new NotFoundException('Table not found in this branch');
    }

    const newToken = await this.prisma.$transaction(async (tx) => {
      await tx.tableQrToken.updateMany({
        where: {
          restaurantId: tenant.restaurantId,
          branchId,
          tableId,
          isActive: true,
        },
        data: {
          isActive: false,
          revokedAt: new Date(),
        },
      });

      const created = await tx.tableQrToken.create({
        data: {
          restaurantId: tenant.restaurantId,
          branchId,
          tableId,
          token: this.generateSecureToken(),
          isActive: true,
          expiresAt,
          createdByUserId: actorUserId,
        },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'TABLE_QR_REGENERATED',
          entityType: 'TableQrToken',
          entityId: created.id,
          metadata: { tableId, tableNumber: table.tableNumber },
          ipAddress,
        },
        tx,
      );

      return created;
    });

    const qrUrl = this.buildQrTargetUrl(newToken.token);
    const dataUrl = await QRCode.toDataURL(qrUrl, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
    });

    return {
      tableId: table.id,
      tableNumber: table.tableNumber,
      tokenId: newToken.id,
      token: newToken.token,
      qrUrl,
      dataUrl,
      expiresAt: newToken.expiresAt,
      createdAt: newToken.createdAt,
    };
  }

  async setQrTokenActive(
    tenant: TenantContext,
    tableId: string,
    tokenId: string,
    actorUserId: string,
    isActive: boolean,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.tableQrToken.findFirst({
        where: {
          id: tokenId,
          tableId,
          branchId,
          restaurantId: tenant.restaurantId,
        },
        select: { id: true, expiresAt: true },
      });

      if (!existing) {
        throw new NotFoundException('QR token not found for this table');
      }

      if (isActive && existing.expiresAt && existing.expiresAt <= new Date()) {
        throw new BadRequestException(
          'Cannot activate an expired QR token; regenerate a new token instead',
        );
      }

      const updated = await tx.tableQrToken.update({
        where: { id: tokenId },
        data: {
          isActive,
          revokedAt: isActive ? null : new Date(),
        },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: isActive ? 'TABLE_QR_ACTIVATED' : 'TABLE_QR_DEACTIVATED',
          entityType: 'TableQrToken',
          entityId: tokenId,
          metadata: { tableId },
          ipAddress,
        },
        tx,
      );

      return updated;
    });
  }

  // --------------------------------
  // PUBLIC QR VALIDATION & CUSTOMER SESSION
  // --------------------------------

  /**
   * Authoritatively resolves a table QR token to its restaurant, branch, and table.
   * Rejects missing, deactivated, revoked, or expired tokens, and inactive tables/branches.
   */
  async resolveQrToken(token: string) {
    const normalizedToken = token.trim();
    if (!normalizedToken || normalizedToken.length < 16) {
      throw new NotFoundException('QR code is invalid, expired, or deactivated');
    }

    const record = await this.prisma.tableQrToken.findUnique({
      where: { token: normalizedToken },
      select: {
        id: true,
        isActive: true,
        expiresAt: true,
        revokedAt: true,
        table: {
          select: {
            id: true,
            tableNumber: true,
            label: true,
            capacity: true,
            floorArea: true,
            status: true,
            isActive: true,
            sessions: {
              where: {
                status: {
                  in: [
                    TableSessionStatus.OPEN,
                    TableSessionStatus.BILL_REQUESTED,
                  ],
                },
              },
              take: 1,
              select: {
                id: true,
                status: true,
                guestCount: true,
                openedAt: true,
              },
            },
            branch: {
              select: {
                id: true,
                name: true,
                code: true,
                timezone: true,
                status: true,
                restaurant: {
                  select: {
                    id: true,
                    name: true,
                    slug: true,
                    logoUrl: true,
                    status: true,
                    settings: {
                      select: {
                        currency: true,
                        taxInclusivePrices: true,
                        allowOnlineOrders: true,
                        allowCashPayments: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (
      !record ||
      !record.isActive ||
      record.revokedAt !== null ||
      (record.expiresAt && record.expiresAt <= new Date()) ||
      !record.table.isActive ||
      record.table.status === TableStatus.OUT_OF_SERVICE ||
      record.table.branch.status !== BranchStatus.ACTIVE ||
      record.table.branch.restaurant.status === RestaurantStatus.SUSPENDED ||
      record.table.branch.restaurant.status === RestaurantStatus.CANCELLED
    ) {
      throw new NotFoundException('QR code is invalid, expired, or deactivated');
    }

    await this.prisma.tableQrToken.update({
      where: { id: record.id },
      data: { lastScannedAt: new Date() },
    });

    const { table } = record;
    const { branch } = table;
    const { restaurant } = branch;

    return {
      qrTokenId: record.id,
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        slug: restaurant.slug,
        logoUrl: restaurant.logoUrl,
        currency: restaurant.settings?.currency ?? 'INR',
        taxInclusivePrices: restaurant.settings?.taxInclusivePrices ?? false,
        allowOnlineOrders: restaurant.settings?.allowOnlineOrders ?? true,
        allowCashPayments: restaurant.settings?.allowCashPayments ?? true,
      },
      branch: {
        id: branch.id,
        name: branch.name,
        code: branch.code,
        timezone: branch.timezone,
      },
      table: {
        id: table.id,
        tableNumber: table.tableNumber,
        label: table.label,
        capacity: table.capacity,
        floorArea: table.floorArea,
        status: table.status,
      },
      activeSession: table.sessions[0] ?? null,
    };
  }

  async startOrJoinQrSession(
    token: string,
    dto: PublicOpenSessionDto,
    ipAddress?: string,
  ) {
    const resolved = await this.resolveQrToken(token);

    if (resolved.activeSession) {
      return {
        ...resolved,
        session: resolved.activeSession,
      };
    }

    let session;
    try {
      session = await this.prisma.$transaction(async (tx) => {
        const created = await tx.tableSession.create({
          data: {
            restaurantId: resolved.restaurant.id,
            branchId: resolved.branch.id,
            tableId: resolved.table.id,
            status: TableSessionStatus.OPEN,
            guestCount: dto.guestCount ?? null,
            customerPhone: dto.customerPhone?.trim() || null,
          },
          select: {
            id: true,
            status: true,
            guestCount: true,
            openedAt: true,
          },
        });

        await tx.restaurantTable.update({
          where: { id: resolved.table.id },
          data: { status: TableStatus.OCCUPIED },
        });

        await this.auditService.record(
          {
            restaurantId: resolved.restaurant.id,
            branchId: resolved.branch.id,
            action: 'TABLE_SESSION_OPENED_BY_QR',
            entityType: 'TableSession',
            entityId: created.id,
            metadata: {
              tableId: resolved.table.id,
              qrTokenId: resolved.qrTokenId,
            },
            ipAddress,
          },
          tx,
        );

        return created;
      });
    } catch (error) {
      // Concurrent QR scans on the same table hit the partial unique index; return the active session.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.tableSession.findFirst({
          where: {
            tableId: resolved.table.id,
            status: {
              in: [
                TableSessionStatus.OPEN,
                TableSessionStatus.BILL_REQUESTED,
              ],
            },
          },
          select: {
            id: true,
            status: true,
            guestCount: true,
            openedAt: true,
          },
        });
        if (existing) {
          session = existing;
        } else {
          throw error;
        }
      } else {
        throw error;
      }
    }

    return {
      ...resolved,
      table: {
        ...resolved.table,
        status: TableStatus.OCCUPIED,
      },
      activeSession: session,
      session,
    };
  }

  // --------------------------------
  // STAFF TABLE SESSION MANAGEMENT
  // --------------------------------

  async listBranchSessions(
    tenant: TenantContext,
    query: ListTableSessionsQueryDto,
  ) {
    const branchId = this.requireBranchId(tenant);
    return this.prisma.tableSession.findMany({
      where: {
        restaurantId: tenant.restaurantId,
        branchId,
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: { openedAt: 'desc' },
      select: {
        id: true,
        tableId: true,
        status: true,
        guestCount: true,
        customerPhone: true,
        notes: true,
        assignedWaiterId: true,
        openedAt: true,
        closedAt: true,
        table: {
          select: {
            id: true,
            tableNumber: true,
            label: true,
            floorArea: true,
          },
        },
      },
    });
  }

  async openTableSession(
    tenant: TenantContext,
    tableId: string,
    actorUserId: string,
    dto: OpenTableSessionDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    const table = await this.prisma.restaurantTable.findFirst({
      where: { id: tableId, branchId, restaurantId: tenant.restaurantId },
      select: { id: true, isActive: true, status: true },
    });
    if (!table) {
      throw new NotFoundException('Table not found in this branch');
    }
    if (!table.isActive || table.status === TableStatus.OUT_OF_SERVICE) {
      throw new BadRequestException(
        'Cannot open a session for an inactive or out-of-service table',
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const session = await tx.tableSession.create({
          data: {
            restaurantId: tenant.restaurantId,
            branchId,
            tableId,
            status: TableSessionStatus.OPEN,
            guestCount: dto.guestCount ?? null,
            customerPhone: dto.customerPhone?.trim() || null,
            notes: dto.notes?.trim() || null,
            openedByUserId: actorUserId,
            assignedWaiterId: dto.assignedWaiterId ?? null,
          },
        });

        await tx.restaurantTable.update({
          where: { id: tableId },
          data: { status: TableStatus.OCCUPIED },
        });

        await this.auditService.record(
          {
            restaurantId: tenant.restaurantId,
            branchId,
            actorUserId,
            action: 'TABLE_SESSION_OPENED',
            entityType: 'TableSession',
            entityId: session.id,
            metadata: { tableId },
            ipAddress,
          },
          tx,
        );

        return session;
      });
    } catch (error) {
      this.handleUniqueError(
        error,
        'An open session already exists for this table',
      );
    }
  }

  async closeTableSession(
    tenant: TenantContext,
    sessionId: string,
    actorUserId: string,
    dto: CloseTableSessionDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.tableSession.findFirst({
        where: {
          id: sessionId,
          branchId,
          restaurantId: tenant.restaurantId,
        },
        select: { id: true, tableId: true, status: true, notes: true },
      });

      if (!existing) {
        throw new NotFoundException('Table session not found in this branch');
      }

      if (existing.status === TableSessionStatus.CLOSED) {
        throw new BadRequestException('Table session is already closed');
      }

      const closed = await tx.tableSession.update({
        where: { id: existing.id },
        data: {
          status: TableSessionStatus.CLOSED,
          closedAt: new Date(),
          closedByUserId: actorUserId,
          ...(dto.notes !== undefined ? { notes: dto.notes.trim() } : {}),
        },
      });

      await tx.restaurantTable.update({
        where: { id: existing.tableId },
        data: { status: TableStatus.AVAILABLE },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'TABLE_SESSION_CLOSED',
          entityType: 'TableSession',
          entityId: existing.id,
          metadata: { tableId: existing.tableId },
          ipAddress,
        },
        tx,
      );

      return closed;
    });
  }

  // --------------------------------
  // HELPERS
  // --------------------------------

  private async findActiveTableTokenOrThrow(
    tenant: TenantContext,
    tableId: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    const table = await this.prisma.restaurantTable.findFirst({
      where: { id: tableId, branchId, restaurantId: tenant.restaurantId },
      select: { id: true, tableNumber: true },
    });
    if (!table) {
      throw new NotFoundException('Table not found in this branch');
    }

    const activeToken = await this.prisma.tableQrToken.findFirst({
      where: {
        tableId,
        branchId,
        restaurantId: tenant.restaurantId,
        isActive: true,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!activeToken) {
      throw new NotFoundException(
        'No active QR token found for this table; regenerate one first',
      );
    }

    return { table, activeToken };
  }

  private serializeTable(
    table: Prisma.RestaurantTableGetPayload<{ select: typeof TABLE_SELECT }>,
  ) {
    const now = new Date();
    const activeToken =
      table.qrTokens.find(
        (t) =>
          t.isActive &&
          t.revokedAt === null &&
          (!t.expiresAt || t.expiresAt > now),
      ) ?? null;

    return {
      id: table.id,
      restaurantId: table.restaurantId,
      branchId: table.branchId,
      tableNumber: table.tableNumber,
      label: table.label,
      capacity: table.capacity,
      floorArea: table.floorArea,
      status: table.status,
      isActive: table.isActive,
      activeQr: activeToken
        ? {
            id: activeToken.id,
            token: activeToken.token,
            qrUrl: this.buildQrTargetUrl(activeToken.token),
            expiresAt: activeToken.expiresAt,
            lastScannedAt: activeToken.lastScannedAt,
          }
        : null,
      qrTokens: table.qrTokens.map((t) => ({
        id: t.id,
        isActive: t.isActive,
        expiresAt: t.expiresAt,
        revokedAt: t.revokedAt,
        lastScannedAt: t.lastScannedAt,
        createdAt: t.createdAt,
      })),
      activeSession: table.sessions[0] ?? null,
      createdAt: table.createdAt,
      updatedAt: table.updatedAt,
    };
  }

  private generateSecureToken(): string {
    return `tq_${randomBytes(24).toString('base64url')}`;
  }

  private buildQrTargetUrl(token: string): string {
    return `${this.customerWebUrl}/t/${token}`;
  }

  private requireBranchId(tenant: TenantContext): string {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    return tenant.branchId;
  }

  private handleUniqueError(error: unknown, message: string): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(message);
    }
    throw error;
  }
}
