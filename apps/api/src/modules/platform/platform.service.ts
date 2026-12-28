import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BranchStatus,
  MembershipStatus,
  Prisma,
  RestaurantStatus,
  TenantRole,
  UserStatus,
} from '../../generated/prisma/client.js';
import { PasswordHasher } from '../../common/security/password-hasher.service.js';
import { generateDeliveryToken } from '../../common/tokens/delivery-token.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { slugifyRestaurantName } from '../auth/auth.utils.js';
import { USER_SAFE_SELECT } from '../users/users.service.js';
import type {
  CreatePlatformRestaurantWithOwnerDto,
  ListPlatformRestaurantsQueryDto,
  PaginationQueryDto,
  UpdateRestaurantStatusDto,
} from './dto/platform.dto.js';

@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly passwordHasher: PasswordHasher,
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

  async createRestaurantWithOwner(
    actorUserId: string,
    dto: CreatePlatformRestaurantWithOwnerDto,
    ipAddress?: string,
  ) {
    const email = dto.ownerEmail.trim().toLowerCase();
    const existingOwner = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingOwner) {
      throw new ConflictException(
        'An account with this owner email already exists',
      );
    }

    const passwordHash = await this.passwordHasher.hash(dto.ownerPassword);
    const slug =
      dto.restaurantSlug?.trim().toLowerCase() ||
      `${slugifyRestaurantName(dto.restaurantName)}-${randomBytes(3).toString('hex')}`;
    const timezone = dto.timezone?.trim() || 'Asia/Kolkata';

    try {
      return await this.prisma.$transaction(async (tx) => {
        const owner = await tx.user.create({
          data: {
            name: dto.ownerName.trim(),
            email,
            phone: dto.ownerPhone?.trim() || null,
            passwordHash,
            isPlatformAdmin: false,
            status: UserStatus.ACTIVE,
          },
          select: USER_SAFE_SELECT,
        });

        const restaurant = await tx.restaurant.create({
          data: {
            name: dto.restaurantName.trim(),
            legalName: dto.legalName?.trim() || null,
            slug,
            gstin: dto.gstin?.trim().toUpperCase() || null,
            status: dto.status ?? RestaurantStatus.ACTIVE,
          },
          select: {
            id: true,
            name: true,
            legalName: true,
            slug: true,
            gstin: true,
            status: true,
            createdAt: true,
          },
        });

        await tx.restaurantSettings.create({
          data: {
            restaurantId: restaurant.id,
            timezone,
            upiVpa: dto.upiVpa?.trim() || null,
            upiPayeeName:
              dto.upiPayeeName?.trim() || dto.restaurantName.trim(),
          },
        });

        const branch = await tx.branch.create({
          data: {
            restaurantId: restaurant.id,
            name: dto.branchName?.trim() || 'Main Branch',
            code: dto.branchCode?.trim().toUpperCase() || 'MAIN',
            city: dto.city?.trim() || null,
            timezone,
            deliveryToken: generateDeliveryToken(),
            status: BranchStatus.ACTIVE,
          },
          select: {
            id: true,
            name: true,
            code: true,
            city: true,
            timezone: true,
            status: true,
          },
        });

        await tx.membership.create({
          data: {
            restaurantId: restaurant.id,
            userId: owner.id,
            role: TenantRole.OWNER,
            status: MembershipStatus.ACTIVE,
            joinedAt: new Date(),
          },
        });

        await this.auditService.record(
          {
            restaurantId: restaurant.id,
            branchId: branch.id,
            actorUserId,
            action: 'PLATFORM_RESTAURANT_CREATED',
            entityType: 'Restaurant',
            entityId: restaurant.id,
            metadata: {
              slug: restaurant.slug,
              ownerUserId: owner.id,
              ownerEmail: owner.email,
            },
            ipAddress,
          },
          tx,
        );

        return {
          restaurant,
          branch,
          owner,
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Owner email or restaurant slug is already in use',
        );
      }
      throw error;
    }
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
