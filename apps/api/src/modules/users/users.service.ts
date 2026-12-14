import { Injectable, NotFoundException } from '@nestjs/common';
import { MembershipStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';

export const USER_SAFE_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  isPlatformAdmin: true,
  status: true,
  emailVerifiedAt: true,
  phoneVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...USER_SAFE_SELECT,
        memberships: {
          where: { status: MembershipStatus.ACTIVE },
          select: {
            id: true,
            role: true,
            status: true,
            joinedAt: true,
            restaurant: {
              select: {
                id: true,
                name: true,
                slug: true,
                status: true,
              },
            },
            branchMemberships: {
              where: { isActive: true },
              select: {
                id: true,
                role: true,
                branch: {
                  select: {
                    id: true,
                    name: true,
                    code: true,
                    status: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
    ipAddress?: string,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        },
        select: USER_SAFE_SELECT,
      });

      await this.auditService.record(
        {
          actorUserId: userId,
          action: 'USER_PROFILE_UPDATED',
          entityType: 'User',
          entityId: userId,
          metadata: {
            updatedFields: Object.keys(dto),
          },
          ipAddress,
        },
        tx,
      );

      return user;
    });

    return updated;
  }
}
