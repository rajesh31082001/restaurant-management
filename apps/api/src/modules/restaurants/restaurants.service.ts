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
} from '../../generated/prisma/client.js';
import type { AuthenticatedUser } from '../../common/security/auth-types.js';
import { generateDeliveryToken } from '../../common/tokens/delivery-token.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { slugifyRestaurantName } from '../auth/auth.utils.js';
import type {
  CreateRestaurantDto,
  UpdateRestaurantDto,
} from './dto/restaurants.dto.js';

const RESTAURANT_DETAIL_SELECT = {
  id: true,
  name: true,
  legalName: true,
  slug: true,
  email: true,
  phone: true,
  gstin: true,
  logoUrl: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  settings: {
    select: {
      id: true,
      currency: true,
      timezone: true,
      locale: true,
      taxInclusivePrices: true,
      allowOnlineOrders: true,
      allowCashPayments: true,
      upiVpa: true,
      upiPayeeName: true,
      invoicePrefix: true,
      defaultGstType: true,
    },
  },
  _count: {
    select: {
      branches: true,
      memberships: true,
    },
  },
} as const;

@Injectable()
export class RestaurantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listUserRestaurants(
    userOrId: string | Pick<AuthenticatedUser, 'id' | 'isPlatformAdmin'>,
  ) {
    const isPlatformAdmin =
      typeof userOrId === 'object' && Boolean(userOrId.isPlatformAdmin);

    if (isPlatformAdmin) {
      const restaurants = await this.prisma.restaurant.findMany({
        orderBy: { createdAt: 'asc' },
        select: RESTAURANT_DETAIL_SELECT,
      });

      return restaurants.map((restaurant) => ({
        membershipId: 'PLATFORM_ADMIN',
        tenantRole: 'PLATFORM_ADMIN',
        joinedAt: restaurant.createdAt,
        branchMemberships: [],
        restaurant,
      }));
    }

    const userId = typeof userOrId === 'string' ? userOrId : userOrId.id;
    const memberships = await this.prisma.membership.findMany({
      where: {
        userId,
        status: MembershipStatus.ACTIVE,
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        role: true,
        joinedAt: true,
        restaurant: {
          select: RESTAURANT_DETAIL_SELECT,
        },
        branchMemberships: {
          where: { isActive: true },
          select: {
            branchId: true,
            role: true,
          },
        },
      },
    });

    return memberships.map((membership) => ({
      membershipId: membership.id,
      tenantRole: membership.role,
      joinedAt: membership.joinedAt,
      branchMemberships: membership.branchMemberships,
      restaurant: membership.restaurant,
    }));
  }

  async createRestaurant(
    ownerUserId: string,
    dto: CreateRestaurantDto,
    ipAddress?: string,
  ) {
    const slug =
      dto.slug?.trim().toLowerCase() ||
      `${slugifyRestaurantName(dto.name)}-${randomBytes(3).toString('hex')}`;
    const timezone = dto.timezone?.trim() || 'Asia/Kolkata';

    try {
      return await this.prisma.$transaction(async (tx) => {
        const restaurant = await tx.restaurant.create({
          data: {
            name: dto.name.trim(),
            legalName: dto.legalName?.trim() || null,
            slug,
            email: dto.email?.trim().toLowerCase() || null,
            phone: dto.phone?.trim() || null,
            gstin: dto.gstin?.trim().toUpperCase() || null,
            logoUrl: dto.logoUrl?.trim() || null,
            status: RestaurantStatus.PENDING,
          },
          select: { id: true, slug: true },
        });

        await tx.restaurantSettings.create({
          data: {
            restaurantId: restaurant.id,
            timezone,
          },
        });

        const branch = await tx.branch.create({
          data: {
            restaurantId: restaurant.id,
            name: dto.branchName?.trim() || 'Main Branch',
            code: dto.branchCode?.trim().toUpperCase() || 'MAIN',
            timezone,
            deliveryToken: generateDeliveryToken(),
            status: BranchStatus.ACTIVE,
          },
          select: { id: true, code: true },
        });

        await tx.membership.create({
          data: {
            restaurantId: restaurant.id,
            userId: ownerUserId,
            role: TenantRole.OWNER,
            status: MembershipStatus.ACTIVE,
            joinedAt: new Date(),
          },
        });

        await this.auditService.record(
          {
            restaurantId: restaurant.id,
            branchId: branch.id,
            actorUserId: ownerUserId,
            action: 'RESTAURANT_CREATED',
            entityType: 'Restaurant',
            entityId: restaurant.id,
            metadata: { slug: restaurant.slug, initialBranchCode: branch.code },
            ipAddress,
          },
          tx,
        );

        return tx.restaurant.findUniqueOrThrow({
          where: { id: restaurant.id },
          select: RESTAURANT_DETAIL_SELECT,
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Restaurant slug is already in use');
      }
      throw error;
    }
  }

  async getRestaurant(restaurantId: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: RESTAURANT_DETAIL_SELECT,
    });

    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    return restaurant;
  }

  async updateRestaurant(
    restaurantId: string,
    actorUserId: string,
    dto: UpdateRestaurantDto,
    ipAddress?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.restaurant.findUnique({
        where: { id: restaurantId },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException('Restaurant not found');
      }

      const hasRestaurantFields =
        dto.name !== undefined ||
        dto.legalName !== undefined ||
        dto.email !== undefined ||
        dto.phone !== undefined ||
        dto.gstin !== undefined ||
        dto.logoUrl !== undefined;

      if (hasRestaurantFields) {
        await tx.restaurant.update({
          where: { id: restaurantId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.legalName !== undefined
              ? { legalName: dto.legalName.trim() }
              : {}),
            ...(dto.email !== undefined
              ? { email: dto.email.trim().toLowerCase() }
              : {}),
            ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
            ...(dto.gstin !== undefined
              ? { gstin: dto.gstin.trim().toUpperCase() }
              : {}),
            ...(dto.logoUrl !== undefined
              ? { logoUrl: dto.logoUrl.trim() }
              : {}),
          },
        });
      }

      if (dto.settings) {
        const s = dto.settings;
        await tx.restaurantSettings.upsert({
          where: { restaurantId },
          create: {
            restaurantId,
            ...(s.currency !== undefined ? { currency: s.currency } : {}),
            ...(s.timezone !== undefined ? { timezone: s.timezone } : {}),
            ...(s.locale !== undefined ? { locale: s.locale } : {}),
            ...(s.taxInclusivePrices !== undefined
              ? { taxInclusivePrices: s.taxInclusivePrices }
              : {}),
            ...(s.allowOnlineOrders !== undefined
              ? { allowOnlineOrders: s.allowOnlineOrders }
              : {}),
            ...(s.allowCashPayments !== undefined
              ? { allowCashPayments: s.allowCashPayments }
              : {}),
            ...(s.upiVpa !== undefined ? { upiVpa: s.upiVpa.trim() } : {}),
            ...(s.upiPayeeName !== undefined
              ? { upiPayeeName: s.upiPayeeName.trim() }
              : {}),
            ...(s.invoicePrefix !== undefined
              ? { invoicePrefix: s.invoicePrefix.trim().toUpperCase() }
              : {}),
            ...(s.defaultGstType !== undefined
              ? { defaultGstType: s.defaultGstType }
              : {}),
          },
          update: {
            ...(s.currency !== undefined ? { currency: s.currency } : {}),
            ...(s.timezone !== undefined ? { timezone: s.timezone } : {}),
            ...(s.locale !== undefined ? { locale: s.locale } : {}),
            ...(s.taxInclusivePrices !== undefined
              ? { taxInclusivePrices: s.taxInclusivePrices }
              : {}),
            ...(s.allowOnlineOrders !== undefined
              ? { allowOnlineOrders: s.allowOnlineOrders }
              : {}),
            ...(s.allowCashPayments !== undefined
              ? { allowCashPayments: s.allowCashPayments }
              : {}),
            ...(s.upiVpa !== undefined ? { upiVpa: s.upiVpa.trim() } : {}),
            ...(s.upiPayeeName !== undefined
              ? { upiPayeeName: s.upiPayeeName.trim() }
              : {}),
            ...(s.invoicePrefix !== undefined
              ? { invoicePrefix: s.invoicePrefix.trim().toUpperCase() }
              : {}),
            ...(s.defaultGstType !== undefined
              ? { defaultGstType: s.defaultGstType }
              : {}),
          },
        });
      }

      await this.auditService.record(
        {
          restaurantId,
          actorUserId,
          action: 'RESTAURANT_UPDATED',
          entityType: 'Restaurant',
          entityId: restaurantId,
          metadata: {
            updatedFields: Object.keys(dto),
          },
          ipAddress,
        },
        tx,
      );

      return tx.restaurant.findUniqueOrThrow({
        where: { id: restaurantId },
        select: RESTAURANT_DETAIL_SELECT,
      });
    });
  }
}
