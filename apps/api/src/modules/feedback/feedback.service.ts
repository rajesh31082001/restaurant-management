import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  Prisma,
  ServiceRecoveryStatus,
} from '../../generated/prisma/client.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { TablesService } from '../tables/tables.service.js';
import type {
  ListFeedbackQueryDto,
  SubmitCustomerFeedbackDto,
  UpdateFeedbackRecoveryDto,
} from './dto/feedback.dto.js';
import {
  assertValidRecoveryTransition,
  evaluateFeedbackPolicy,
} from './feedback-policy.js';

@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly tablesService: TablesService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  // --------------------------------
  // PUBLIC QR FEEDBACK & GOOGLE REVIEW TRACKING
  // --------------------------------

  async submitFeedbackByQr(token: string, dto: SubmitCustomerFeedbackDto) {
    const resolved = await this.tablesService.resolveQrToken(token);
    const restaurantId = resolved.restaurant.id;
    const branchId = resolved.branch.id;
    const cleanIdempotency = dto.idempotencyKey?.trim() || null;

    if (cleanIdempotency) {
      const existing = await this.prisma.customerFeedback.findUnique({
        where: {
          branchId_idempotencyKey: {
            branchId,
            idempotencyKey: cleanIdempotency,
          },
        },
      });
      if (existing) {
        const decision = evaluateFeedbackPolicy({
          rating: existing.rating,
          lowRatingThreshold: 3,
          googleReviewUrl:
            existing.googleReviewUrlShown ?? resolved.branch.googleReviewUrl,
        });
        return {
          isDuplicate: true,
          feedback: existing,
          googleReview: {
            enabled: decision.inviteToGoogleReview,
            url: decision.googleReviewUrl,
            invitationMessage: decision.inviteToGoogleReview
              ? 'We value every guest voice. Please share your honest review on Google!'
              : null,
          },
        };
      }
    }

    const settings = await this.prisma.restaurantSettings.findUnique({
      where: { restaurantId },
      select: { feedbackLowRatingThreshold: true },
    });
    const lowRatingThreshold = settings?.feedbackLowRatingThreshold ?? 3;

    const decision = evaluateFeedbackPolicy({
      rating: dto.rating,
      lowRatingThreshold,
      googleReviewUrl: resolved.branch.googleReviewUrl ?? null,
    });

    const normalizedPhone = dto.customerPhone?.trim()
      ? dto.customerPhone.trim().replace(/\s+/g, '')
      : null;

    let customerId: string | null = null;
    if (normalizedPhone) {
      const customer = await this.prisma.customer.upsert({
        where: {
          restaurantId_phone: {
            restaurantId,
            phone: normalizedPhone,
          },
        },
        create: {
          restaurantId,
          name: dto.customerName?.trim() || null,
          phone: normalizedPhone,
          whatsappNumber: normalizedPhone,
        },
        update:
          dto.customerName !== undefined
            ? { name: dto.customerName.trim() || null }
            : {},
        select: { id: true },
      });
      customerId = customer.id;
    }

    const now = new Date();
    const created = await this.prisma.customerFeedback.create({
      data: {
        restaurantId,
        branchId,
        tableSessionId: resolved.activeSession?.id ?? null,
        customerId,
        idempotencyKey: cleanIdempotency,
        rating: dto.rating,
        foodRating: dto.foodRating ?? null,
        serviceRating: dto.serviceRating ?? null,
        comment: dto.comment?.trim() || null,
        customerName: dto.customerName?.trim() || null,
        customerPhone: normalizedPhone,
        tableNumberSnapshot: resolved.table.tableNumber,
        googleReviewUrlShown: decision.googleReviewUrl,
        googleReviewInvitedAt: decision.inviteToGoogleReview ? now : null,
        recoveryStatus: decision.initialRecoveryStatus,
        ownerAlertTriggeredAt: decision.requiresServiceRecovery ? now : null,
      },
    });

    await this.auditService.record({
      restaurantId,
      branchId,
      action: decision.requiresServiceRecovery
        ? 'NEGATIVE_FEEDBACK_ALERT_RECORDED'
        : 'CUSTOMER_FEEDBACK_SUBMITTED',
      entityType: 'CustomerFeedback',
      entityId: created.id,
      metadata: {
        rating: created.rating,
        recoveryStatus: created.recoveryStatus,
        googleReviewInvited: decision.inviteToGoogleReview,
      },
    });

    if (decision.requiresServiceRecovery && this.notificationsService) {
      await this.notificationsService.triggerAutoServiceRecoveryAlert({
        restaurantId,
        branchId,
        branchName: resolved.branch.name,
        feedbackId: created.id,
        tableNumber: resolved.table.tableNumber,
        rating: created.rating,
        comment: created.comment ?? 'Guest left low rating without comment',
      });
    }

    return {
      isDuplicate: false,
      feedback: created,
      // Equal invitation policy: ALL customers (1 to 5 stars) receive the exact same public review invitation.
      googleReview: {
        enabled: decision.inviteToGoogleReview,
        url: decision.googleReviewUrl,
        invitationMessage: decision.inviteToGoogleReview
          ? 'We value every guest voice. Please share your honest review on Google!'
          : null,
      },
    };
  }

  async trackGoogleReviewClick(token: string, feedbackId: string) {
    const resolved = await this.tablesService.resolveQrToken(token);
    const feedback = await this.prisma.customerFeedback.findFirst({
      where: {
        id: feedbackId,
        restaurantId: resolved.restaurant.id,
        branchId: resolved.branch.id,
      },
      select: {
        id: true,
        googleReviewUrlShown: true,
        googleReviewClickedAt: true,
      },
    });

    if (!feedback) {
      throw new NotFoundException('Feedback record not found for this table');
    }

    const now = feedback.googleReviewClickedAt ?? new Date();
    if (!feedback.googleReviewClickedAt) {
      await this.prisma.customerFeedback.update({
        where: { id: feedback.id },
        data: { googleReviewClickedAt: now },
      });

      await this.auditService.record({
        restaurantId: resolved.restaurant.id,
        branchId: resolved.branch.id,
        action: 'GOOGLE_REVIEW_LINK_CLICKED',
        entityType: 'CustomerFeedback',
        entityId: feedback.id,
      });
    }

    return {
      tracked: true,
      feedbackId: feedback.id,
      googleReviewClickedAt: now,
      googleReviewUrl:
        feedback.googleReviewUrlShown ?? resolved.branch.googleReviewUrl ?? null,
    };
  }

  // --------------------------------
  // STAFF & OWNER FEEDBACK & SERVICE RECOVERY
  // --------------------------------

  async listFeedback(tenant: TenantContext, query: ListFeedbackQueryDto) {
    const scopeBranchId = tenant.branchId ?? query.branchId;
    if (query.branchId && !tenant.branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { id: query.branchId, restaurantId: tenant.restaurantId },
        select: { id: true },
      });
      if (!branch) {
        throw new NotFoundException('Branch not found in this restaurant');
      }
    }

    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 30, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerFeedbackWhereInput = {
      restaurantId: tenant.restaurantId,
      ...(scopeBranchId ? { branchId: scopeBranchId } : {}),
      ...(query.recoveryStatus ? { recoveryStatus: query.recoveryStatus } : {}),
      ...((query.minRating !== undefined || query.maxRating !== undefined)
        ? {
            rating: {
              ...(query.minRating !== undefined ? { gte: query.minRating } : {}),
              ...(query.maxRating !== undefined ? { lte: query.maxRating } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.customerFeedback.findMany({
        where,
        include: {
          branch: { select: { id: true, name: true, code: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.customerFeedback.count({ where }),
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

  async getFeedbackSummary(
    tenant: TenantContext,
    branchIdFilter?: string,
  ) {
    const scopeBranchId = tenant.branchId ?? branchIdFilter;
    const where: Prisma.CustomerFeedbackWhereInput = {
      restaurantId: tenant.restaurantId,
      ...(scopeBranchId ? { branchId: scopeBranchId } : {}),
    };

    const records = await this.prisma.customerFeedback.findMany({
      where,
      select: {
        rating: true,
        recoveryStatus: true,
        googleReviewInvitedAt: true,
        googleReviewClickedAt: true,
      },
    });

    const totalCount = records.length;
    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingSum = 0;
    let pendingRecoveryCount = 0;
    let inProgressRecoveryCount = 0;
    let resolvedRecoveryCount = 0;
    let googleInvitedCount = 0;
    let googleClickedCount = 0;

    for (const r of records) {
      ratingSum += r.rating;
      distribution[r.rating] = (distribution[r.rating] ?? 0) + 1;
      if (r.recoveryStatus === ServiceRecoveryStatus.PENDING) {
        pendingRecoveryCount++;
      } else if (r.recoveryStatus === ServiceRecoveryStatus.IN_PROGRESS) {
        inProgressRecoveryCount++;
      } else if (r.recoveryStatus === ServiceRecoveryStatus.RESOLVED) {
        resolvedRecoveryCount++;
      }
      if (r.googleReviewInvitedAt) googleInvitedCount++;
      if (r.googleReviewClickedAt) googleClickedCount++;
    }

    return {
      totalCount,
      averageRating:
        totalCount > 0 ? Number((ratingSum / totalCount).toFixed(2)) : 0,
      ratingDistribution: distribution,
      recovery: {
        pendingCount: pendingRecoveryCount,
        inProgressCount: inProgressRecoveryCount,
        resolvedCount: resolvedRecoveryCount,
      },
      googleReviews: {
        invitedCount: googleInvitedCount,
        clickedCount: googleClickedCount,
        clickThroughRatePercent:
          googleInvitedCount > 0
            ? Number(((googleClickedCount / googleInvitedCount) * 100).toFixed(2))
            : 0,
      },
    };
  }

  async updateRecoveryStatus(
    tenant: TenantContext,
    feedbackId: string,
    actorUserId: string,
    dto: UpdateFeedbackRecoveryDto,
    ipAddress?: string,
  ) {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is required');
    }
    const branchId = tenant.branchId;

    const existing = await this.prisma.customerFeedback.findFirst({
      where: {
        id: feedbackId,
        restaurantId: tenant.restaurantId,
        branchId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Feedback record not found in this branch');
    }

    assertValidRecoveryTransition(existing.recoveryStatus, dto.recoveryStatus);

    if (dto.assignedToUserId) {
      const member = await this.prisma.branchMembership.findFirst({
        where: {
          restaurantId: tenant.restaurantId,
          branchId,
          isActive: true,
          membership: {
            userId: dto.assignedToUserId,
            status: 'ACTIVE',
          },
        },
        select: { id: true },
      });
      if (!member) {
        throw new NotFoundException(
          'Assigned staff member does not have active access to this branch',
        );
      }
    }

    const now = new Date();
    const updated = await this.prisma.customerFeedback.update({
      where: { id: existing.id },
      data: {
        recoveryStatus: dto.recoveryStatus,
        ...(dto.recoveryNotes !== undefined
          ? { recoveryNotes: dto.recoveryNotes.trim() || null }
          : {}),
        ...(dto.assignedToUserId !== undefined
          ? { assignedToUserId: dto.assignedToUserId }
          : {}),
        ...(dto.recoveryStatus === ServiceRecoveryStatus.RESOLVED
          ? { resolvedAt: now, resolvedByUserId: actorUserId }
          : {}),
      },
      include: {
        branch: { select: { id: true, name: true, code: true } },
      },
    });

    await this.auditService.record({
      restaurantId: tenant.restaurantId,
      branchId,
      actorUserId,
      action: 'FEEDBACK_RECOVERY_UPDATED',
      entityType: 'CustomerFeedback',
      entityId: updated.id,
      metadata: {
        fromStatus: existing.recoveryStatus,
        toStatus: updated.recoveryStatus,
        assignedToUserId: updated.assignedToUserId,
      },
      ipAddress,
    });

    return updated;
  }
}
