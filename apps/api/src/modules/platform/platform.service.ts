import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { USER_SAFE_SELECT } from '../users/users.service.js';
import type {
  ListPlatformRestaurantsQueryDto,
  PaginationQueryDto,
  UpdateRestaurantStatusDto,
} from './dto/platform.dto.js';

@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listRestaurants(query: ListPlatformRestaurantsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where = query.status ? { status: query.status } : {};

    const [items, total] = await Promise.all([
      this.prisma.restaurant.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          legalName: true,
          slug: true,
          email: true,
          phone: true,
          gstin: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: { branches: true, memberships: true },
          },
        },
      }),
      this.prisma.restaurant.count({ where }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async updateRestaurantStatus(
    restaurantId: string,
    actorUserId: string,
    dto: UpdateRestaurantStatusDto,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, status: true },
    });

    if (!existing) {
      throw new NotFoundException('Restaurant not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.restaurant.update({
        where: { id: restaurantId },
        data: { status: dto.status },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          updatedAt: true,
        },
      });

      await this.auditService.record(
        {
          restaurantId,
          actorUserId,
          action: 'PLATFORM_RESTAURANT_STATUS_UPDATED',
          entityType: 'Restaurant',
          entityId: restaurantId,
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

  async listUsers(query: PaginationQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: USER_SAFE_SELECT,
      }),
      this.prisma.user.count(),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
