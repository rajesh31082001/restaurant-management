import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InvitationStatus,
  MembershipStatus,
  Prisma,
  TenantRole,
  UserStatus,
} from '../../generated/prisma/client.js';
import type {
  AuthenticatedUser,
  TenantContext,
} from '../../common/security/auth-types.js';
import { PasswordHasher } from '../../common/security/password-hasher.service.js';
import {
  BRANCH_ROLE_PERMISSIONS,
  TENANT_ROLE_PERMISSIONS,
} from '../../common/security/permissions.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthEmailService } from '../auth/auth-email.service.js';
import { AuthService, type RequestMeta } from '../auth/auth.service.js';
import { USER_SAFE_SELECT } from '../users/users.service.js';
import type {
  AcceptInvitationWithSignupDto,
  AddRestaurantMemberDto,
  BranchAssignmentInput,
  CreateStaffAccountDto,
  CreateStaffInvitationDto,
  UpdateMembershipDto,
  UpsertBranchMembershipDto,
} from './dto/memberships.dto.js';

const MEMBER_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  status: true,
} as const;

const INVITATION_SELECT = {
  id: true,
  restaurantId: true,
  email: true,
  tenantRole: true,
  status: true,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
  createdAt: true,
  invitedBy: {
    select: { id: true, name: true, email: true },
  },
  branchAssignments: {
    select: {
      id: true,
      branchId: true,
      role: true,
      branch: { select: { id: true, name: true, code: true } },
    },
  },
} as const;

@Injectable()
export class MembershipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly authEmailService: AuthEmailService,
    private readonly authService: AuthService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async getTenantContextSummary(tenant: TenantContext) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: tenant.restaurantId },
      select: {
        id: true,
        name: true,
        legalName: true,
        slug: true,
        status: true,
      },
    });

    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    return {
      restaurant,
      membershipId: tenant.membershipId,
      tenantRole: tenant.tenantRole,
      permissions: Array.from(tenant.permissions),
    };
  }

  async getBranchContextSummary(tenant: TenantContext) {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }

    const branch = await this.prisma.branch.findFirst({
      where: {
        id: tenant.branchId,
        restaurantId: tenant.restaurantId,
      },
      select: {
        id: true,
        restaurantId: true,
        name: true,
        code: true,
        timezone: true,
        status: true,
      },
    });

    if (!branch) {
      throw new NotFoundException('Branch not found');
    }

    return {
      branch,
      membershipId: tenant.membershipId,
      tenantRole: tenant.tenantRole,
      branchRole: tenant.branchRole,
      permissions: Array.from(tenant.permissions),
    };
  }

  getRbacRolesCatalog(tenant: TenantContext) {
    return {
      tenantRoles: Object.fromEntries(
        Object.entries(TENANT_ROLE_PERMISSIONS).map(([role, perms]) => [
          role,
          Array.from(perms),
        ]),
      ),
      branchRoles: Object.fromEntries(
        Object.entries(BRANCH_ROLE_PERMISSIONS).map(([role, perms]) => [
          role,
          Array.from(perms),
        ]),
      ),
      currentContext: {
        tenantRole: tenant.tenantRole,
        branchRole: tenant.branchRole,
        effectivePermissions: Array.from(tenant.permissions),
      },
    };
  }

  async listRestaurantMemberships(restaurantId: string) {
    return this.prisma.membership.findMany({
      where: {
        restaurantId,
        status: { not: MembershipStatus.REMOVED },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        role: true,
        status: true,
        invitedAt: true,
        joinedAt: true,
        createdAt: true,
        user: { select: MEMBER_USER_SELECT },
        branchMemberships: {
          where: { isActive: true },
          select: {
            id: true,
            branchId: true,
            role: true,
            isActive: true,
            branch: {
              select: { id: true, name: true, code: true },
            },
          },
        },
      },
    });
  }

  async listBranchMemberships(restaurantId: string, branchId: string) {
    return this.prisma.branchMembership.findMany({
      where: {
        restaurantId,
        branchId,
        isActive: true,
        membership: {
          status: { not: MembershipStatus.REMOVED },
        },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        role: true,
        isActive: true,
        createdAt: true,
        membership: {
          select: {
            id: true,
            role: true,
            status: true,
            user: { select: MEMBER_USER_SELECT },
          },
        },
      },
    });
  }

  async addMember(
    tenant: TenantContext,
    actorUserId: string,
    dto: AddRestaurantMemberDto,
    ipAddress?: string,
  ) {
    this.assertOwnerRoleAssignmentAllowed(tenant, dto.role);
    this.assertRoleOrBranchAssignmentPresent(dto.role, dto.branchAssignments);

    const email = dto.email.trim().toLowerCase();
    const targetUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });

    if (!targetUser) {
      throw new NotFoundException('User with that email does not exist');
    }

    await this.assertBranchesBelongToRestaurant(
      tenant.restaurantId,
      dto.branchAssignments,
    );

    try {
      return await this.prisma.$transaction(async (tx) => {
        const membership = await tx.membership.create({
          data: {
            restaurantId: tenant.restaurantId,
            userId: targetUser.id,
            role: dto.role ?? null,
            status: MembershipStatus.ACTIVE,
            joinedAt: new Date(),
          },
        });

        if (dto.branchAssignments && dto.branchAssignments.length > 0) {
          await tx.branchMembership.createMany({
            data: dto.branchAssignments.map((assignment) => ({
              restaurantId: tenant.restaurantId,
              branchId: assignment.branchId,
              membershipId: membership.id,
              role: assignment.role,
              isActive: true,
            })),
          });
        }

        await this.auditService.record(
          {
            restaurantId: tenant.restaurantId,
            actorUserId,
            action: 'MEMBERSHIP_CREATED',
            entityType: 'Membership',
            entityId: membership.id,
            metadata: {
              targetUserId: targetUser.id,
              role: dto.role ?? null,
              branchCount: dto.branchAssignments?.length ?? 0,
            },
            ipAddress,
          },
          tx,
        );

        return tx.membership.findUniqueOrThrow({
          where: { id: membership.id },
          select: {
            id: true,
            role: true,
            status: true,
            joinedAt: true,
            user: { select: MEMBER_USER_SELECT },
            branchMemberships: {
              select: {
                id: true,
                branchId: true,
                role: true,
                isActive: true,
              },
            },
          },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'User is already a member of this restaurant',
        );
      }
      throw error;
    }
  }

  async createStaffAccount(
    tenant: TenantContext,
    actorUserId: string,
    dto: CreateStaffAccountDto,
    ipAddress?: string,
  ) {
    this.assertOwnerRoleAssignmentAllowed(tenant, dto.tenantRole);
    this.assertRoleOrBranchAssignmentPresent(
      dto.tenantRole,
      dto.branchAssignments,
    );

    const email = dto.email.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictException(
        'A user with this email already exists. Add them as an existing member instead.',
      );
    }

    await this.assertBranchesBelongToRestaurant(
      tenant.restaurantId,
      dto.branchAssignments,
    );

    const passwordHash = await this.passwordHasher.hash(dto.password);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            name: dto.name.trim(),
            email,
            phone: dto.phone?.trim() || null,
            passwordHash,
            status: UserStatus.ACTIVE,
          },
          select: { id: true },
        });

        const membership = await tx.membership.create({
          data: {
            restaurantId: tenant.restaurantId,
            userId: user.id,
            role: dto.tenantRole ?? null,
            status: MembershipStatus.ACTIVE,
            joinedAt: new Date(),
          },
        });

        if (dto.branchAssignments && dto.branchAssignments.length > 0) {
          await tx.branchMembership.createMany({
            data: dto.branchAssignments.map((assignment) => ({
              restaurantId: tenant.restaurantId,
              branchId: assignment.branchId,
              membershipId: membership.id,
              role: assignment.role,
              isActive: true,
            })),
          });
        }

        await this.auditService.record(
          {
            restaurantId: tenant.restaurantId,
            actorUserId,
            action: 'STAFF_ACCOUNT_CREATED',
            entityType: 'Membership',
            entityId: membership.id,
            metadata: {
              targetUserId: user.id,
              tenantRole: dto.tenantRole ?? null,
              branchCount: dto.branchAssignments?.length ?? 0,
            },
            ipAddress,
          },
          tx,
        );

        return tx.membership.findUniqueOrThrow({
          where: { id: membership.id },
          select: {
            id: true,
            role: true,
            status: true,
            joinedAt: true,
            user: { select: MEMBER_USER_SELECT },
            branchMemberships: {
              select: {
                id: true,
                branchId: true,
                role: true,
                isActive: true,
                branch: {
                  select: { id: true, name: true, code: true },
                },
              },
            },
          },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('A user with this email already exists');
      }
      throw error;
    }
  }

  async updateMembership(
    tenant: TenantContext,
    actorUserId: string,
    membershipId: string,
    dto: UpdateMembershipDto,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.membership.findFirst({
      where: {
        id: membershipId,
        restaurantId: tenant.restaurantId,
      },
      select: {
        id: true,
        userId: true,
        role: true,
        status: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Membership not found in this restaurant');
    }

    if (
      (existing.role === TenantRole.OWNER || dto.role === TenantRole.OWNER) &&
      tenant.tenantRole !== TenantRole.OWNER
    ) {
      throw new ForbiddenException(
        'Only an OWNER can modify OWNER memberships',
      );
    }

    const demotingOwner =
      existing.role === TenantRole.OWNER &&
      ((dto.role !== undefined && dto.role !== TenantRole.OWNER) ||
        (dto.status !== undefined && dto.status !== MembershipStatus.ACTIVE));

    if (demotingOwner) {
      const activeOwners = await this.prisma.membership.count({
        where: {
          restaurantId: tenant.restaurantId,
          role: TenantRole.OWNER,
          status: MembershipStatus.ACTIVE,
        },
      });
      if (activeOwners <= 1) {
        throw new BadRequestException(
          'Restaurant must retain at least one active OWNER',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.membership.update({
        where: { id: existing.id },
        data: {
          ...(dto.role !== undefined ? { role: dto.role } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
        },
        select: {
          id: true,
          role: true,
          status: true,
          user: { select: MEMBER_USER_SELECT },
        },
      });

      if (dto.status === MembershipStatus.REMOVED) {
        await tx.branchMembership.updateMany({
          where: {
            membershipId: existing.id,
            restaurantId: tenant.restaurantId,
          },
          data: { isActive: false },
        });
      }

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          actorUserId,
          action: 'MEMBERSHIP_UPDATED',
          entityType: 'Membership',
          entityId: existing.id,
          metadata: {
            role: updated.role,
            status: updated.status,
          },
          ipAddress,
        },
        tx,
      );

      return updated;
    });
  }

  async removeMember(
    tenant: TenantContext,
    actorUserId: string,
    membershipId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.membership.findFirst({
      where: {
        id: membershipId,
        restaurantId: tenant.restaurantId,
      },
      select: {
        id: true,
        userId: true,
        role: true,
        status: true,
      },
    });

    if (!existing || existing.status === MembershipStatus.REMOVED) {
      throw new NotFoundException('Membership not found in this restaurant');
    }

    if (existing.userId === actorUserId) {
      throw new BadRequestException('You cannot remove your own membership');
    }

    if (
      existing.role === TenantRole.OWNER &&
      tenant.tenantRole !== TenantRole.OWNER
    ) {
      throw new ForbiddenException(
        'Only an OWNER can remove an OWNER membership',
      );
    }

    if (
      existing.role === TenantRole.OWNER &&
      existing.status === MembershipStatus.ACTIVE
    ) {
      const activeOwners = await this.prisma.membership.count({
        where: {
          restaurantId: tenant.restaurantId,
          role: TenantRole.OWNER,
          status: MembershipStatus.ACTIVE,
        },
      });
      if (activeOwners <= 1) {
        throw new BadRequestException(
          'Restaurant must retain at least one active OWNER',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.membership.update({
        where: { id: existing.id },
        data: { status: MembershipStatus.REMOVED },
      });

      await tx.branchMembership.updateMany({
        where: {
          membershipId: existing.id,
          restaurantId: tenant.restaurantId,
        },
        data: { isActive: false },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          actorUserId,
          action: 'MEMBERSHIP_REMOVED',
          entityType: 'Membership',
          entityId: existing.id,
          metadata: {
            removedUserId: existing.userId,
            previousRole: existing.role,
          },
          ipAddress,
        },
        tx,
      );
    });
  }

  async upsertBranchMembership(
    tenant: TenantContext,
    actorUserId: string,
    membershipId: string,
    branchId: string,
    dto: UpsertBranchMembershipDto,
    ipAddress?: string,
  ) {
    const [membership, branch] = await Promise.all([
      this.prisma.membership.findFirst({
        where: { id: membershipId, restaurantId: tenant.restaurantId },
        select: { id: true },
      }),
      this.prisma.branch.findFirst({
        where: { id: branchId, restaurantId: tenant.restaurantId },
        select: { id: true },
      }),
    ]);

    if (!membership) {
      throw new NotFoundException('Membership not found in this restaurant');
    }
    if (!branch) {
      throw new NotFoundException('Branch not found in this restaurant');
    }

    const isActive = dto.isActive ?? true;

    return this.prisma.$transaction(async (tx) => {
      const branchMembership = await tx.branchMembership.upsert({
        where: {
          membershipId_branchId: {
            membershipId: membership.id,
            branchId: branch.id,
          },
        },
        create: {
          restaurantId: tenant.restaurantId,
          membershipId: membership.id,
          branchId: branch.id,
          role: dto.role,
          isActive,
        },
        update: {
          role: dto.role,
          isActive,
        },
        select: {
          id: true,
          restaurantId: true,
          branchId: true,
          membershipId: true,
          role: true,
          isActive: true,
        },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId: branch.id,
          actorUserId,
          action: 'BRANCH_MEMBERSHIP_UPSERTED',
          entityType: 'BranchMembership',
          entityId: branchMembership.id,
          metadata: {
            membershipId: membership.id,
            role: dto.role,
            isActive,
          },
          ipAddress,
        },
        tx,
      );

      return branchMembership;
    });
  }

  async deactivateBranchMembership(
    tenant: TenantContext,
    actorUserId: string,
    membershipId: string,
    branchId: string,
    ipAddress?: string,
  ): Promise<void> {
    const existing = await this.prisma.branchMembership.findFirst({
      where: {
        restaurantId: tenant.restaurantId,
        membershipId,
        branchId,
      },
      select: { id: true, isActive: true },
    });

    if (!existing) {
      throw new NotFoundException(
        'Branch membership not found in this restaurant',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.branchMembership.update({
        where: { id: existing.id },
        data: { isActive: false },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'BRANCH_MEMBERSHIP_DEACTIVATED',
          entityType: 'BranchMembership',
          entityId: existing.id,
          metadata: { membershipId },
          ipAddress,
        },
        tx,
      );
    });
  }

  async createInvitation(
    tenant: TenantContext,
    actorUserId: string,
    dto: CreateStaffInvitationDto,
    ipAddress?: string,
  ) {
    this.assertOwnerRoleAssignmentAllowed(tenant, dto.tenantRole);
    this.assertRoleOrBranchAssignmentPresent(
      dto.tenantRole,
      dto.branchAssignments,
    );

    const email = dto.email.trim().toLowerCase();

    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: tenant.restaurantId },
      select: { id: true, name: true },
    });
    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    const existingActiveMembership = await this.prisma.membership.findFirst({
      where: {
        restaurantId: tenant.restaurantId,
        status: MembershipStatus.ACTIVE,
        user: { email },
      },
      select: { id: true },
    });
    if (existingActiveMembership) {
      throw new ConflictException(
        'User is already an active member of this restaurant',
      );
    }

    await this.assertBranchesBelongToRestaurant(
      tenant.restaurantId,
      dto.branchAssignments,
    );

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const invitation = await this.prisma.$transaction(async (tx) => {
      await tx.staffInvitation.updateMany({
        where: {
          restaurantId: tenant.restaurantId,
          email,
          status: InvitationStatus.PENDING,
        },
        data: {
          status: InvitationStatus.REVOKED,
          revokedAt: new Date(),
        },
      });

      const created = await tx.staffInvitation.create({
        data: {
          restaurantId: tenant.restaurantId,
          invitedByUserId: actorUserId,
          email,
          tenantRole: dto.tenantRole ?? null,
          tokenHash,
          status: InvitationStatus.PENDING,
          expiresAt,
        },
        select: { id: true },
      });

      if (dto.branchAssignments && dto.branchAssignments.length > 0) {
        await tx.staffInvitationBranch.createMany({
          data: dto.branchAssignments.map((assignment) => ({
            invitationId: created.id,
            restaurantId: tenant.restaurantId,
            branchId: assignment.branchId,
            role: assignment.role,
          })),
        });
      }

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          actorUserId,
          action: 'STAFF_INVITATION_CREATED',
          entityType: 'StaffInvitation',
          entityId: created.id,
          metadata: {
            email,
            tenantRole: dto.tenantRole ?? null,
            branchCount: dto.branchAssignments?.length ?? 0,
          },
          ipAddress,
        },
        tx,
      );

      return tx.staffInvitation.findUniqueOrThrow({
        where: { id: created.id },
        select: INVITATION_SELECT,
      });
    });

    await this.authEmailService.sendStaffInvitation(
      email,
      restaurant.name,
      rawToken,
    );

    return invitation;
  }

  async listInvitations(restaurantId: string) {
    return this.prisma.staffInvitation.findMany({
      where: { restaurantId },
      orderBy: { createdAt: 'desc' },
      select: INVITATION_SELECT,
    });
  }

  async revokeInvitation(
    tenant: TenantContext,
    actorUserId: string,
    invitationId: string,
    ipAddress?: string,
  ): Promise<void> {
    const invitation = await this.prisma.staffInvitation.findFirst({
      where: { id: invitationId, restaurantId: tenant.restaurantId },
      select: { id: true, status: true },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found in this restaurant');
    }

    if (invitation.status !== InvitationStatus.PENDING) {
      throw new BadRequestException(
        'Only pending invitations can be revoked',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.staffInvitation.update({
        where: { id: invitation.id },
        data: {
          status: InvitationStatus.REVOKED,
          revokedAt: new Date(),
        },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          actorUserId,
          action: 'STAFF_INVITATION_REVOKED',
          entityType: 'StaffInvitation',
          entityId: invitation.id,
          ipAddress,
        },
        tx,
      );
    });
  }

  async acceptInvitationForCurrentUser(
    user: AuthenticatedUser,
    rawToken: string,
    ipAddress?: string,
  ) {
    const invitation = await this.findValidPendingInvitation(rawToken);
    if (invitation.email !== user.email.toLowerCase()) {
      throw new ForbiddenException(
        'This invitation was issued for a different email address',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await this.claimInvitationTx(tx, invitation.id);
      const membership = await this.applyInvitationMembershipTx(
        tx,
        invitation,
        user.id,
        ipAddress,
      );
      return membership;
    });
  }

  async acceptInvitationWithSignup(
    dto: AcceptInvitationWithSignupDto,
    meta: RequestMeta,
  ) {
    const invitation = await this.findValidPendingInvitation(dto.token);

    const existingUser = await this.prisma.user.findUnique({
      where: { email: invitation.email },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictException(
        'An account with this email already exists; sign in to accept the invitation',
      );
    }

    const passwordHash = await this.passwordHasher.hash(dto.password);

    return this.prisma.$transaction(async (tx) => {
      await this.claimInvitationTx(tx, invitation.id);

      const user = await tx.user.create({
        data: {
          name: dto.name.trim(),
          email: invitation.email,
          phone: dto.phone?.trim() || null,
          passwordHash,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
        select: USER_SAFE_SELECT,
      });

      const membership = await this.applyInvitationMembershipTx(
        tx,
        invitation,
        user.id,
        meta.ipAddress,
      );

      const tokens = await this.authService.issueSessionTx(tx, user.id, meta);

      return { user, membership, tokens };
    });
  }

  private async findValidPendingInvitation(rawToken: string) {
    const tokenHash = this.hashToken(rawToken);
    const invitation = await this.prisma.staffInvitation.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        restaurantId: true,
        email: true,
        tenantRole: true,
        status: true,
        expiresAt: true,
        branchAssignments: {
          select: { branchId: true, role: true },
        },
      },
    });

    if (
      !invitation ||
      invitation.status !== InvitationStatus.PENDING ||
      invitation.expiresAt <= new Date()
    ) {
      throw new BadRequestException('Invalid or expired staff invitation');
    }

    return invitation;
  }

  private async claimInvitationTx(
    tx: Prisma.TransactionClient,
    invitationId: string,
  ): Promise<void> {
    const claimed = await tx.staffInvitation.updateMany({
      where: { id: invitationId, status: InvitationStatus.PENDING },
      data: {
        status: InvitationStatus.ACCEPTED,
        acceptedAt: new Date(),
      },
    });
    if (claimed.count !== 1) {
      throw new BadRequestException('Invitation has already been processed');
    }
  }

  private async applyInvitationMembershipTx(
    tx: Prisma.TransactionClient,
    invitation: {
      id: string;
      restaurantId: string;
      tenantRole: TenantRole | null;
      branchAssignments: { branchId: string; role: Prisma.BranchMembershipUncheckedCreateInput['role'] }[];
    },
    userId: string,
    ipAddress?: string,
  ) {
    const existing = await tx.membership.findUnique({
      where: {
        restaurantId_userId: {
          restaurantId: invitation.restaurantId,
          userId,
        },
      },
      select: { id: true, status: true },
    });

    if (existing?.status === MembershipStatus.ACTIVE) {
      throw new ConflictException(
        'User is already an active member of this restaurant',
      );
    }

    const membership = existing
      ? await tx.membership.update({
          where: { id: existing.id },
          data: {
            role: invitation.tenantRole,
            status: MembershipStatus.ACTIVE,
            joinedAt: new Date(),
          },
          select: { id: true },
        })
      : await tx.membership.create({
          data: {
            restaurantId: invitation.restaurantId,
            userId,
            role: invitation.tenantRole,
            status: MembershipStatus.ACTIVE,
            invitedAt: new Date(),
            joinedAt: new Date(),
          },
          select: { id: true },
        });

    for (const assignment of invitation.branchAssignments) {
      await tx.branchMembership.upsert({
        where: {
          membershipId_branchId: {
            membershipId: membership.id,
            branchId: assignment.branchId,
          },
        },
        create: {
          restaurantId: invitation.restaurantId,
          membershipId: membership.id,
          branchId: assignment.branchId,
          role: assignment.role,
          isActive: true,
        },
        update: {
          role: assignment.role,
          isActive: true,
        },
      });
    }

    await this.auditService.record(
      {
        restaurantId: invitation.restaurantId,
        actorUserId: userId,
        action: 'STAFF_INVITATION_ACCEPTED',
        entityType: 'StaffInvitation',
        entityId: invitation.id,
        metadata: {
          membershipId: membership.id,
          tenantRole: invitation.tenantRole,
          branchCount: invitation.branchAssignments.length,
        },
        ipAddress,
      },
      tx,
    );

    return tx.membership.findUniqueOrThrow({
      where: { id: membership.id },
      select: {
        id: true,
        restaurantId: true,
        role: true,
        status: true,
        joinedAt: true,
        branchMemberships: {
          where: { isActive: true },
          select: { id: true, branchId: true, role: true, isActive: true },
        },
      },
    });
  }

  private assertOwnerRoleAssignmentAllowed(
    tenant: TenantContext,
    role?: TenantRole,
  ): void {
    if (role === TenantRole.OWNER && tenant.tenantRole !== TenantRole.OWNER) {
      throw new ForbiddenException('Only an OWNER can assign the OWNER role');
    }
  }

  private assertRoleOrBranchAssignmentPresent(
    role?: TenantRole,
    branchAssignments?: BranchAssignmentInput[],
  ): void {
    if (!role && (!branchAssignments || branchAssignments.length === 0)) {
      throw new BadRequestException(
        'Provide either a tenant role or at least one branch assignment',
      );
    }
  }

  private async assertBranchesBelongToRestaurant(
    restaurantId: string,
    branchAssignments?: BranchAssignmentInput[],
  ): Promise<void> {
    const branchIds = branchAssignments?.map((b) => b.branchId) ?? [];
    if (branchIds.length === 0) {
      return;
    }

    const uniqueBranchIds = [...new Set(branchIds)];
    const matchingBranches = await this.prisma.branch.findMany({
      where: {
        id: { in: uniqueBranchIds },
        restaurantId,
      },
      select: { id: true },
    });

    if (matchingBranches.length !== uniqueBranchIds.length) {
      throw new ForbiddenException(
        'One or more branches do not belong to this restaurant',
      );
    }
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }
}
