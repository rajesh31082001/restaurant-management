import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BranchStatus,
  Prisma,
  TenantRole,
} from '../../generated/prisma/client.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { generateDeliveryToken } from '../../common/tokens/delivery-token.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import type {
  CreateBranchDto,
  ListBranchesQueryDto,
  OperatingHourInputDto,
  UpdateBranchDto,
  UpdateBranchStatusDto,
} from './dto/branches.dto.js';

const BRANCH_DETAIL_SELECT = {
  id: true,
  restaurantId: true,
  name: true,
  code: true,
  email: true,
  phone: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  state: true,
  postalCode: true,
  country: true,
  timezone: true,
  gstin: true,
  upiVpa: true,
  upiPayeeName: true,
  googleReviewUrl: true,
  latitude: true,
  longitude: true,
  dineInMaxDistanceMeters: true,
  deliveryMaxDistanceKm: true,
  allowDeliveryOrders: true,
  deliveryToken: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  operatingHours: {
    orderBy: { dayOfWeek: 'asc' },
    select: {
      id: true,
      dayOfWeek: true,
      openTime: true,
      closeTime: true,
      isClosed: true,
    },
  },
} as const;

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listBranches(tenant: TenantContext, query: ListBranchesQueryDto) {
    const isTenantAdmin =
      tenant.tenantRole === TenantRole.OWNER ||
      tenant.tenantRole === TenantRole.RESTAURANT_ADMIN;

    const where: Prisma.BranchWhereInput = {
      restaurantId: tenant.restaurantId,
      ...(query.status ? { status: query.status } : {}),
      ...(!isTenantAdmin
        ? tenant.allowedBranchIds
          ? { id: { in: tenant.allowedBranchIds } }
          : {
              branchMemberships: {
                some: {
                  membershipId: tenant.membershipId,
                  isActive: true,
                },
              },
            }
        : {}),
    };

    return this.prisma.branch.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      select: BRANCH_DETAIL_SELECT,
    });
  }

  async createBranch(
    tenant: TenantContext,
    actorUserId: string,
    dto: CreateBranchDto,
    ipAddress?: string,
  ) {
    if (dto.operatingHours) {
      this.validateOperatingHours(dto.operatingHours);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const branch = await tx.branch.create({
          data: {
            restaurantId: tenant.restaurantId,
            name: dto.name.trim(),
            code: dto.code.trim().toUpperCase(),
            email: dto.email?.trim().toLowerCase() || null,
            phone: dto.phone?.trim() || null,
            addressLine1: dto.addressLine1?.trim() || null,
            addressLine2: dto.addressLine2?.trim() || null,
            city: dto.city?.trim() || null,
            state: dto.state?.trim() || null,
            postalCode: dto.postalCode?.trim() || null,
            country: dto.country ?? 'IN',
            timezone: dto.timezone ?? 'Asia/Kolkata',
            gstin: dto.gstin?.trim().toUpperCase() || null,
            upiVpa: dto.upiVpa?.trim() || null,
            upiPayeeName: dto.upiPayeeName?.trim() || null,
            googleReviewUrl: dto.googleReviewUrl?.trim() || null,
            ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
            ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
            ...(dto.dineInMaxDistanceMeters !== undefined
              ? { dineInMaxDistanceMeters: dto.dineInMaxDistanceMeters }
              : {}),
            ...(dto.deliveryMaxDistanceKm !== undefined
              ? { deliveryMaxDistanceKm: dto.deliveryMaxDistanceKm }
              : {}),
            ...(dto.allowDeliveryOrders !== undefined
              ? { allowDeliveryOrders: dto.allowDeliveryOrders }
              : {}),
            deliveryToken: generateDeliveryToken(),
            status: BranchStatus.ACTIVE,
          },
          select: { id: true, code: true },
        });

        if (dto.operatingHours && dto.operatingHours.length > 0) {
          await this.upsertOperatingHoursTx(
            tx,
            tenant.restaurantId,
            branch.id,
            dto.operatingHours,
          );
        }

        await this.auditService.record(
          {
            restaurantId: tenant.restaurantId,
            branchId: branch.id,
            actorUserId,
            action: 'BRANCH_CREATED',
            entityType: 'Branch',
            entityId: branch.id,
            metadata: { code: branch.code },
            ipAddress,
          },
          tx,
        );

        return tx.branch.findUniqueOrThrow({
          where: { id: branch.id },
          select: BRANCH_DETAIL_SELECT,
        });
      });
    } catch (error) {
      this.handleUniqueBranchError(error);
    }
  }

  async getBranch(tenant: TenantContext) {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }

    const branch = await this.prisma.branch.findFirst({
      where: {
        id: tenant.branchId,
        restaurantId: tenant.restaurantId,
      },
      select: BRANCH_DETAIL_SELECT,
    });

    if (!branch) {
      throw new NotFoundException('Branch not found');
    }

    if (!branch.deliveryToken) {
      const generated = generateDeliveryToken();
      return this.prisma.branch.update({
        where: { id: branch.id },
        data: { deliveryToken: generated },
        select: BRANCH_DETAIL_SELECT,
      });
    }

    return branch;
  }

  async updateBranch(
    tenant: TenantContext,
    actorUserId: string,
    dto: UpdateBranchDto,
    ipAddress?: string,
  ) {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    const branchId = tenant.branchId;

    if (dto.operatingHours) {
      this.validateOperatingHours(dto.operatingHours);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.branch.findFirst({
          where: { id: branchId, restaurantId: tenant.restaurantId },
          select: { id: true },
        });
        if (!existing) {
          throw new NotFoundException('Branch not found');
        }

        const hasScalarFields =
          dto.name !== undefined ||
          dto.code !== undefined ||
          dto.email !== undefined ||
          dto.phone !== undefined ||
          dto.addressLine1 !== undefined ||
          dto.addressLine2 !== undefined ||
          dto.city !== undefined ||
          dto.state !== undefined ||
          dto.postalCode !== undefined ||
          dto.country !== undefined ||
          dto.timezone !== undefined ||
          dto.gstin !== undefined ||
          dto.upiVpa !== undefined ||
          dto.upiPayeeName !== undefined ||
          dto.googleReviewUrl !== undefined ||
          dto.latitude !== undefined ||
          dto.longitude !== undefined ||
          dto.dineInMaxDistanceMeters !== undefined ||
          dto.deliveryMaxDistanceKm !== undefined ||
          dto.allowDeliveryOrders !== undefined;

        if (hasScalarFields) {
          await tx.branch.update({
            where: { id: branchId },
            data: {
              ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
              ...(dto.code !== undefined
                ? { code: dto.code.trim().toUpperCase() }
                : {}),
              ...(dto.email !== undefined
                ? { email: dto.email.trim().toLowerCase() }
                : {}),
              ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
              ...(dto.addressLine1 !== undefined
                ? { addressLine1: dto.addressLine1.trim() }
                : {}),
              ...(dto.addressLine2 !== undefined
                ? { addressLine2: dto.addressLine2.trim() }
                : {}),
              ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
              ...(dto.state !== undefined ? { state: dto.state.trim() } : {}),
              ...(dto.postalCode !== undefined
                ? { postalCode: dto.postalCode.trim() }
                : {}),
              ...(dto.country !== undefined ? { country: dto.country } : {}),
              ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
              ...(dto.gstin !== undefined
                ? { gstin: dto.gstin.trim().toUpperCase() }
                : {}),
              ...(dto.upiVpa !== undefined
                ? { upiVpa: dto.upiVpa.trim() }
                : {}),
              ...(dto.upiPayeeName !== undefined
                ? { upiPayeeName: dto.upiPayeeName.trim() }
                : {}),
              ...(dto.googleReviewUrl !== undefined
                ? {
                    googleReviewUrl: dto.googleReviewUrl
                      ? dto.googleReviewUrl.trim() || null
                      : null,
                  }
                : {}),
              ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
              ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
              ...(dto.dineInMaxDistanceMeters !== undefined
                ? { dineInMaxDistanceMeters: dto.dineInMaxDistanceMeters }
                : {}),
              ...(dto.deliveryMaxDistanceKm !== undefined
                ? { deliveryMaxDistanceKm: dto.deliveryMaxDistanceKm }
                : {}),
              ...(dto.allowDeliveryOrders !== undefined
                ? { allowDeliveryOrders: dto.allowDeliveryOrders }
                : {}),
            },
          });
        }

        if (dto.operatingHours) {
          await this.upsertOperatingHoursTx(
            tx,
            tenant.restaurantId,
            branchId,
            dto.operatingHours,
          );
        }

        await this.auditService.record(
          {
            restaurantId: tenant.restaurantId,
            branchId,
            actorUserId,
            action: 'BRANCH_UPDATED',
            entityType: 'Branch',
            entityId: branchId,
            metadata: {
              updatedFields: Object.keys(dto),
            },
            ipAddress,
          },
          tx,
        );

        return tx.branch.findUniqueOrThrow({
          where: { id: branchId },
          select: BRANCH_DETAIL_SELECT,
        });
      });
    } catch (error) {
      this.handleUniqueBranchError(error);
    }
  }

  async updateBranchStatus(
    tenant: TenantContext,
    actorUserId: string,
    dto: UpdateBranchStatusDto,
    ipAddress?: string,
  ) {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    const branchId = tenant.branchId;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.branch.findFirst({
        where: { id: branchId, restaurantId: tenant.restaurantId },
        select: { id: true, status: true },
      });
      if (!existing) {
        throw new NotFoundException('Branch not found');
      }

      const updated = await tx.branch.update({
        where: { id: branchId },
        data: { status: dto.status },
        select: BRANCH_DETAIL_SELECT,
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'BRANCH_STATUS_UPDATED',
          entityType: 'Branch',
          entityId: branchId,
          metadata: {
            previousStatus: existing.status,
            newStatus: dto.status,
          },
          ipAddress,
        },
        tx,
      );

      return updated;
    });
  }

  async regenerateDeliveryToken(
    tenant: TenantContext,
    actorUserId: string,
    ipAddress?: string,
  ) {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    const branchId = tenant.branchId;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.branch.findFirst({
        where: { id: branchId, restaurantId: tenant.restaurantId },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException('Branch not found');
      }

      const nextToken = generateDeliveryToken();
      const updated = await tx.branch.update({
        where: { id: branchId },
        data: { deliveryToken: nextToken },
        select: BRANCH_DETAIL_SELECT,
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'BRANCH_DELIVERY_TOKEN_REGENERATED',
          entityType: 'Branch',
          entityId: branchId,
          ipAddress,
        },
        tx,
      );

      return updated;
    });
  }

  private validateOperatingHours(hours: OperatingHourInputDto[]): void {
    const seenDays = new Set<number>();
    for (const entry of hours) {
      if (seenDays.has(entry.dayOfWeek)) {
        throw new BadRequestException(
          `Duplicate operating hours for dayOfWeek ${entry.dayOfWeek}`,
        );
      }
      seenDays.add(entry.dayOfWeek);

      if (!entry.isClosed) {
        if (!entry.openTime || !entry.closeTime) {
          throw new BadRequestException(
            `openTime and closeTime are required for dayOfWeek ${entry.dayOfWeek} when not closed`,
          );
        }
        if (entry.openTime === entry.closeTime) {
          throw new BadRequestException(
            `openTime and closeTime cannot be identical for dayOfWeek ${entry.dayOfWeek}`,
          );
        }
      }
    }
  }

  private async upsertOperatingHoursTx(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    branchId: string,
    hours: OperatingHourInputDto[],
  ): Promise<void> {
    for (const entry of hours) {
      await tx.branchOperatingHour.upsert({
        where: {
          branchId_dayOfWeek: {
            branchId,
            dayOfWeek: entry.dayOfWeek,
          },
        },
        create: {
          restaurantId,
          branchId,
          dayOfWeek: entry.dayOfWeek,
          isClosed: entry.isClosed,
          openTime: entry.isClosed ? null : (entry.openTime ?? null),
          closeTime: entry.isClosed ? null : (entry.closeTime ?? null),
        },
        update: {
          isClosed: entry.isClosed,
          openTime: entry.isClosed ? null : (entry.openTime ?? null),
          closeTime: entry.isClosed ? null : (entry.closeTime ?? null),
        },
      });
    }
  }

  private handleUniqueBranchError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(
        'Branch code already exists in this restaurant',
      );
    }
    throw error;
  }
}
