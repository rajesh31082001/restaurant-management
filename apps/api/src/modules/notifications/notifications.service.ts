import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConsentChannel,
  NotificationCategory,
  NotificationChannel,
  NotificationEventType,
  NotificationStatus,
  NotificationTemplateStatus,
  Prisma,
} from '../../generated/prisma/client.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { DevWhatsAppProvider } from '../integrations/whatsapp/dev-whatsapp.provider.js';
import { MetaWhatsAppProvider } from '../integrations/whatsapp/meta-whatsapp.provider.js';
import type { WhatsAppTransport } from '../integrations/whatsapp/whatsapp-transport.interface.js';
import { TablesService } from '../tables/tables.service.js';
import { DEFAULT_WHATSAPP_TEMPLATES } from './default-templates.js';
import type {
  ListNotificationLogsQueryDto,
  PublicUpdateConsentDto,
  SendCampaignDto,
  SendServiceRecoveryAlertDto,
  UpdateCustomerConsentDto,
  UpdateNotificationPreferencesDto,
  UpdateNotificationTemplateDto,
  UpsertNotificationTemplateDto,
} from './dto/notifications.dto.js';
import {
  assertTemplateDispatchable,
  evaluateCustomerConsent,
  extractOrderedTemplateParameters,
  isWhatsAppOptOutKeyword,
  renderTemplateBody,
  requiredConsentPurposeForEvent,
} from './notification-policy.js';
import { NotificationsQueueService } from './notifications.queue.js';

export interface EnqueueNotificationInput {
  restaurantId: string;
  branchId?: string | null;
  customerId?: string | null;
  recipientPhone: string;
  eventType: NotificationEventType;
  category?: NotificationCategory;
  idempotencyKey: string;
  variables: Record<string, string>;
  templateId?: string;
}

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly auditService: AuditService,
    private readonly metaProvider: MetaWhatsAppProvider,
    private readonly devProvider: DevWhatsAppProvider,
    private readonly queueService: NotificationsQueueService,
    @Optional() private readonly tablesService?: TablesService,
  ) {}

  onModuleInit(): void {
    this.queueService.registerHandlers(
      (logId, attempt) => this.dispatchQueuedJob(logId, attempt),
      (logId, attemptsMade, errorMsg) =>
        this.markFinalFailure(logId, attemptsMade, errorMsg),
    );
  }

  // --------------------------------
  // PREFERENCES & TEMPLATES
  // --------------------------------

  async getBranchPreferences(tenant: TenantContext) {
    const branchId = this.requireBranchId(tenant);
    const branchPref = await this.prisma.notificationPreference.findUnique({
      where: {
        restaurantId_scopeKey: {
          restaurantId: tenant.restaurantId,
          scopeKey: branchId,
        },
      },
    });
    if (branchPref) return branchPref;

    const restPref = await this.prisma.notificationPreference.findUnique({
      where: {
        restaurantId_scopeKey: {
          restaurantId: tenant.restaurantId,
          scopeKey: 'RESTAURANT',
        },
      },
    });
    if (restPref) return restPref;

    return {
      restaurantId: tenant.restaurantId,
      branchId,
      scopeKey: branchId,
      whatsappEnabled: true,
      notifyOrderConfirmation: true,
      notifyOrderAccepted: true,
      notifyOrderPreparing: true,
      notifyOrderReady: true,
      notifyWaiterAlert: true,
      notifyBill: true,
      notifyPaymentReceipt: true,
      notifyFeedbackRequest: true,
      notifyServiceRecovery: true,
      marketingEnabled: false,
      staffAlertWhatsappNumber: null,
      ownerAlertWhatsappNumber: null,
      metaPhoneNumberId: null,
      metaWabaId: null,
    };
  }

  async updateBranchPreferences(
    tenant: TenantContext,
    actorUserId: string,
    dto: UpdateNotificationPreferencesDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.notificationPreference.upsert({
        where: {
          restaurantId_scopeKey: {
            restaurantId: tenant.restaurantId,
            scopeKey: branchId,
          },
        },
        create: {
          restaurantId: tenant.restaurantId,
          branchId,
          scopeKey: branchId,
          ...(dto.whatsappEnabled !== undefined
            ? { whatsappEnabled: dto.whatsappEnabled }
            : {}),
          ...(dto.notifyOrderConfirmation !== undefined
            ? { notifyOrderConfirmation: dto.notifyOrderConfirmation }
            : {}),
          ...(dto.notifyOrderAccepted !== undefined
            ? { notifyOrderAccepted: dto.notifyOrderAccepted }
            : {}),
          ...(dto.notifyOrderPreparing !== undefined
            ? { notifyOrderPreparing: dto.notifyOrderPreparing }
            : {}),
          ...(dto.notifyOrderReady !== undefined
            ? { notifyOrderReady: dto.notifyOrderReady }
            : {}),
          ...(dto.notifyWaiterAlert !== undefined
            ? { notifyWaiterAlert: dto.notifyWaiterAlert }
            : {}),
          ...(dto.notifyBill !== undefined ? { notifyBill: dto.notifyBill } : {}),
          ...(dto.notifyPaymentReceipt !== undefined
            ? { notifyPaymentReceipt: dto.notifyPaymentReceipt }
            : {}),
          ...(dto.notifyFeedbackRequest !== undefined
            ? { notifyFeedbackRequest: dto.notifyFeedbackRequest }
            : {}),
          ...(dto.notifyServiceRecovery !== undefined
            ? { notifyServiceRecovery: dto.notifyServiceRecovery }
            : {}),
          ...(dto.marketingEnabled !== undefined
            ? { marketingEnabled: dto.marketingEnabled }
            : {}),
          ...(dto.staffAlertWhatsappNumber !== undefined
            ? {
                staffAlertWhatsappNumber: this.normalizePhone(
                  dto.staffAlertWhatsappNumber,
                ),
              }
            : {}),
          ...(dto.ownerAlertWhatsappNumber !== undefined
            ? {
                ownerAlertWhatsappNumber: this.normalizePhone(
                  dto.ownerAlertWhatsappNumber,
                ),
              }
            : {}),
          ...(dto.metaPhoneNumberId !== undefined
            ? { metaPhoneNumberId: dto.metaPhoneNumberId.trim() || null }
            : {}),
        },
        update: {
          ...(dto.whatsappEnabled !== undefined
            ? { whatsappEnabled: dto.whatsappEnabled }
            : {}),
          ...(dto.notifyOrderConfirmation !== undefined
            ? { notifyOrderConfirmation: dto.notifyOrderConfirmation }
            : {}),
          ...(dto.notifyOrderAccepted !== undefined
            ? { notifyOrderAccepted: dto.notifyOrderAccepted }
            : {}),
          ...(dto.notifyOrderPreparing !== undefined
            ? { notifyOrderPreparing: dto.notifyOrderPreparing }
            : {}),
          ...(dto.notifyOrderReady !== undefined
            ? { notifyOrderReady: dto.notifyOrderReady }
            : {}),
          ...(dto.notifyWaiterAlert !== undefined
            ? { notifyWaiterAlert: dto.notifyWaiterAlert }
            : {}),
          ...(dto.notifyBill !== undefined ? { notifyBill: dto.notifyBill } : {}),
          ...(dto.notifyPaymentReceipt !== undefined
            ? { notifyPaymentReceipt: dto.notifyPaymentReceipt }
            : {}),
          ...(dto.notifyFeedbackRequest !== undefined
            ? { notifyFeedbackRequest: dto.notifyFeedbackRequest }
            : {}),
          ...(dto.notifyServiceRecovery !== undefined
            ? { notifyServiceRecovery: dto.notifyServiceRecovery }
            : {}),
          ...(dto.marketingEnabled !== undefined
            ? { marketingEnabled: dto.marketingEnabled }
            : {}),
          ...(dto.staffAlertWhatsappNumber !== undefined
            ? {
                staffAlertWhatsappNumber: this.normalizePhone(
                  dto.staffAlertWhatsappNumber,
                ),
              }
            : {}),
          ...(dto.ownerAlertWhatsappNumber !== undefined
            ? {
                ownerAlertWhatsappNumber: this.normalizePhone(
                  dto.ownerAlertWhatsappNumber,
                ),
              }
            : {}),
          ...(dto.metaPhoneNumberId !== undefined
            ? { metaPhoneNumberId: dto.metaPhoneNumberId.trim() || null }
            : {}),
        },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'NOTIFICATION_PREFERENCES_UPDATED',
          entityType: 'NotificationPreference',
          entityId: updated.id,
          ipAddress,
        },
        tx,
      );

      return updated;
    });
  }

  async listTemplates(restaurantId: string) {
    const custom = await this.prisma.notificationTemplate.findMany({
      where: { restaurantId },
      orderBy: [{ eventType: 'asc' }, { createdAt: 'asc' }],
    });

    return {
      customTemplates: custom,
      defaultCatalog: Object.values(DEFAULT_WHATSAPP_TEMPLATES),
    };
  }

  async upsertTemplate(
    restaurantId: string,
    actorUserId: string,
    dto: UpsertNotificationTemplateDto,
    ipAddress?: string,
  ) {
    if (dto.branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { id: dto.branchId, restaurantId },
        select: { id: true },
      });
      if (!branch) {
        throw new NotFoundException('Branch not found in this restaurant');
      }
    }

    const lang = dto.languageCode ?? 'en';
    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.notificationTemplate.upsert({
        where: {
          restaurantId_eventType_languageCode: {
            restaurantId,
            eventType: dto.eventType,
            languageCode: lang,
          },
        },
        create: {
          restaurantId,
          branchId: dto.branchId ?? null,
          eventType: dto.eventType,
          category: dto.category,
          channel: NotificationChannel.WHATSAPP,
          metaTemplateName: dto.metaTemplateName.trim(),
          languageCode: lang,
          bodyText: dto.bodyText.trim(),
          variableOrder: dto.variableOrder ?? [],
          approvalStatus:
            dto.approvalStatus ?? NotificationTemplateStatus.APPROVED,
          isActive: dto.isActive ?? true,
        },
        update: {
          category: dto.category,
          branchId: dto.branchId ?? null,
          metaTemplateName: dto.metaTemplateName.trim(),
          bodyText: dto.bodyText.trim(),
          ...(dto.variableOrder !== undefined
            ? { variableOrder: dto.variableOrder }
            : {}),
          ...(dto.approvalStatus !== undefined
            ? { approvalStatus: dto.approvalStatus }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.auditService.record(
        {
          restaurantId,
          branchId: dto.branchId ?? undefined,
          actorUserId,
          action: 'NOTIFICATION_TEMPLATE_UPSERTED',
          entityType: 'NotificationTemplate',
          entityId: saved.id,
          metadata: {
            eventType: saved.eventType,
            metaTemplateName: saved.metaTemplateName,
          },
          ipAddress,
        },
        tx,
      );

      return saved;
    });
  }

  async updateTemplate(
    restaurantId: string,
    templateId: string,
    actorUserId: string,
    dto: UpdateNotificationTemplateDto,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.notificationTemplate.findFirst({
      where: { id: templateId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Notification template not found');
    }

    const updated = await this.prisma.notificationTemplate.update({
      where: { id: existing.id },
      data: {
        ...(dto.metaTemplateName !== undefined
          ? { metaTemplateName: dto.metaTemplateName.trim() }
          : {}),
        ...(dto.bodyText !== undefined ? { bodyText: dto.bodyText.trim() } : {}),
        ...(dto.variableOrder !== undefined
          ? { variableOrder: dto.variableOrder }
          : {}),
        ...(dto.approvalStatus !== undefined
          ? { approvalStatus: dto.approvalStatus }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.auditService.record({
      restaurantId,
      actorUserId,
      action: 'NOTIFICATION_TEMPLATE_UPDATED',
      entityType: 'NotificationTemplate',
      entityId: updated.id,
      ipAddress,
    });

    return updated;
  }

  // --------------------------------
  // CONSENTS & OPT-OUT MANAGEMENT
  // --------------------------------

  async listCustomerConsents(restaurantId: string) {
    return this.prisma.customer.findMany({
      where: { restaurantId },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      select: {
        id: true,
        name: true,
        phone: true,
        whatsappNumber: true,
        consents: {
          where: { channel: ConsentChannel.WHATSAPP },
          select: {
            id: true,
            purpose: true,
            isGranted: true,
            source: true,
            grantedAt: true,
            revokedAt: true,
          },
        },
      },
    });
  }

  async updateCustomerConsent(
    restaurantId: string,
    customerId: string,
    actorUserId: string,
    dto: UpdateCustomerConsentDto,
    ipAddress?: string,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, restaurantId },
      select: { id: true },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found in this restaurant');
    }

    const now = new Date();
    const consent = await this.prisma.customerConsent.upsert({
      where: {
        customerId_channel_purpose: {
          customerId,
          channel: ConsentChannel.WHATSAPP,
          purpose: dto.purpose,
        },
      },
      create: {
        restaurantId,
        customerId,
        channel: ConsentChannel.WHATSAPP,
        purpose: dto.purpose,
        isGranted: dto.isGranted,
        source: 'STAFF_ADMIN',
        grantedAt: dto.isGranted ? now : null,
        revokedAt: dto.isGranted ? null : now,
      },
      update: {
        isGranted: dto.isGranted,
        source: 'STAFF_ADMIN',
        grantedAt: dto.isGranted ? now : undefined,
        revokedAt: dto.isGranted ? null : now,
      },
    });

    await this.auditService.record({
      restaurantId,
      actorUserId,
      action: 'CUSTOMER_CONSENT_UPDATED',
      entityType: 'CustomerConsent',
      entityId: consent.id,
      metadata: {
        customerId,
        purpose: dto.purpose,
        isGranted: dto.isGranted,
      },
      ipAddress,
    });

    return consent;
  }

  async publicUpdateConsentByQr(
    qrToken: string,
    dto: PublicUpdateConsentDto,
  ) {
    if (!this.tablesService) {
      throw new BadRequestException('QR table resolution service unavailable');
    }
    const resolved = await this.tablesService.resolveQrToken(qrToken);
    const phone = this.normalizePhone(dto.phone);
    const customer = await this.prisma.customer.findUnique({
      where: {
        restaurantId_phone: {
          restaurantId: resolved.restaurant.id,
          phone,
        },
      },
      select: { id: true },
    });
    if (!customer) {
      throw new NotFoundException('Customer record not found for phone number');
    }

    const now = new Date();
    return this.prisma.customerConsent.upsert({
      where: {
        customerId_channel_purpose: {
          customerId: customer.id,
          channel: ConsentChannel.WHATSAPP,
          purpose: dto.purpose,
        },
      },
      create: {
        restaurantId: resolved.restaurant.id,
        customerId: customer.id,
        channel: ConsentChannel.WHATSAPP,
        purpose: dto.purpose,
        isGranted: dto.isGranted,
        source: 'QR_SELF_SERVICE',
        grantedAt: dto.isGranted ? now : null,
        revokedAt: dto.isGranted ? null : now,
      },
      update: {
        isGranted: dto.isGranted,
        source: 'QR_SELF_SERVICE',
        grantedAt: dto.isGranted ? now : undefined,
        revokedAt: dto.isGranted ? null : now,
      },
    });
  }

  // --------------------------------
  // LOGS, CAMPAIGNS & SERVICE RECOVERY
  // --------------------------------

  async listLogs(tenant: TenantContext, query: ListNotificationLogsQueryDto) {
    const branchId = this.requireBranchId(tenant);
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where: Prisma.NotificationLogWhereInput = {
      restaurantId: tenant.restaurantId,
      OR: [{ branchId }, { branchId: null }],
      ...(query.status ? { status: query.status } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.eventType ? { eventType: query.eventType } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.notificationLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notificationLog.count({ where }),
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

  async sendServiceRecoveryAlert(
    tenant: TenantContext,
    actorUserId: string,
    dto: SendServiceRecoveryAlertDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    const prefs = await this.getBranchPreferences({
      ...tenant,
      branchId,
    });
    if (!prefs.whatsappEnabled || !prefs.notifyServiceRecovery) {
      throw new BadRequestException(
        'Service recovery WhatsApp alerts are disabled in preferences',
      );
    }

    const branch = await this.prisma.branch.findFirstOrThrow({
      where: { id: branchId, restaurantId: tenant.restaurantId },
      select: { name: true, phone: true },
    });

    const targetPhone =
      dto.recipientPhone ||
      prefs.ownerAlertWhatsappNumber ||
      prefs.staffAlertWhatsappNumber ||
      branch.phone;
    if (!targetPhone) {
      throw new BadRequestException(
        'Configure ownerAlertWhatsappNumber or staffAlertWhatsappNumber before sending recovery alerts',
      );
    }

    const log = await this.enqueueNotification({
      restaurantId: tenant.restaurantId,
      branchId,
      recipientPhone: this.normalizePhone(targetPhone),
      eventType: NotificationEventType.SERVICE_RECOVERY_ALERT,
      category: NotificationCategory.SERVICE_RECOVERY,
      idempotencyKey: `recovery:${branchId}:${dto.tableNumber}:${Date.now()}`,
      variables: {
        table: dto.tableNumber,
        branch_name: branch.name,
        rating: String(dto.rating),
        comment: dto.comment.trim(),
      },
    });

    await this.auditService.record({
      restaurantId: tenant.restaurantId,
      branchId,
      actorUserId,
      action: 'SERVICE_RECOVERY_ALERT_QUEUED',
      entityType: 'NotificationLog',
      entityId: log.id,
      ipAddress,
    });

    return log;
  }

  async sendPromotionalCampaign(
    tenant: TenantContext,
    actorUserId: string,
    dto: SendCampaignDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    const prefs = await this.getBranchPreferences({ ...tenant, branchId });
    if (!prefs.whatsappEnabled || !prefs.marketingEnabled) {
      throw new BadRequestException(
        'Marketing WhatsApp campaigns are disabled in branch preferences',
      );
    }

    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: tenant.restaurantId },
      select: { name: true },
    });

    const template = await this.resolveTemplate(
      tenant.restaurantId,
      NotificationEventType.PROMOTIONAL_CAMPAIGN,
      dto.templateId,
    );
    const templateCheck = assertTemplateDispatchable(template);
    if (!templateCheck.ok) {
      throw new BadRequestException(templateCheck.reason);
    }

    const customers = await this.prisma.customer.findMany({
      where: {
        restaurantId: tenant.restaurantId,
        whatsappNumber: { not: null },
      },
      select: {
        id: true,
        whatsappNumber: true,
        consents: {
          where: { channel: ConsentChannel.WHATSAPP },
          select: { purpose: true, isGranted: true, revokedAt: true },
        },
      },
    });

    let queuedCount = 0;
    let skippedOptOutCount = 0;
    let skippedNoConsentCount = 0;

    for (const customer of customers) {
      if (!customer.whatsappNumber) continue;
      const res = await this.enqueueNotification({
        restaurantId: tenant.restaurantId,
        branchId,
        customerId: customer.id,
        recipientPhone: customer.whatsappNumber,
        eventType: NotificationEventType.PROMOTIONAL_CAMPAIGN,
        category: NotificationCategory.MARKETING,
        idempotencyKey: `campaign:${dto.idempotencyKey.trim()}:${customer.id}`,
        templateId: dto.templateId,
        variables: {
          restaurant_name: restaurant.name,
          offer_message: dto.offerMessage.trim(),
        },
      });
      if (res.status === NotificationStatus.QUEUED) queuedCount++;
      else if (res.status === NotificationStatus.SKIPPED_OPTED_OUT) {
        skippedOptOutCount++;
      } else if (res.status === NotificationStatus.SKIPPED_NO_CONSENT) {
        skippedNoConsentCount++;
      }
    }

    await this.auditService.record({
      restaurantId: tenant.restaurantId,
      branchId,
      actorUserId,
      action: 'WHATSAPP_CAMPAIGN_TRIGGERED',
      entityType: 'NotificationCampaign',
      entityId: dto.idempotencyKey.trim(),
      metadata: {
        queuedCount,
        skippedOptOutCount,
        skippedNoConsentCount,
      },
      ipAddress,
    });

    return {
      queuedCount,
      skippedOptOutCount,
      skippedNoConsentCount,
      totalEvaluated: customers.length,
    };
  }

  // --------------------------------
  // CORE ENQUEUE & BULLMQ DISPATCH
  // --------------------------------

  async enqueueNotification(input: EnqueueNotificationInput) {
    const existing = await this.prisma.notificationLog.findUnique({
      where: {
        restaurantId_idempotencyKey: {
          restaurantId: input.restaurantId,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    if (existing) {
      return existing;
    }

    const template = await this.resolveTemplate(
      input.restaurantId,
      input.eventType,
      input.templateId,
    );
    const category = input.category ?? template.category;
    const requiredPurpose = requiredConsentPurposeForEvent(
      input.eventType,
      category,
    );

    const renderedBody = renderTemplateBody(template.bodyText, input.variables);

    const templateCheck = assertTemplateDispatchable(template);
    if (!templateCheck.ok) {
      return this.prisma.notificationLog.create({
        data: {
          restaurantId: input.restaurantId,
          branchId: input.branchId ?? null,
          customerId: input.customerId ?? null,
          idempotencyKey: input.idempotencyKey,
          eventType: input.eventType,
          category,
          channel: NotificationChannel.WHATSAPP,
          recipientPhone: input.recipientPhone,
          templateName: template.metaTemplateName,
          renderedBody,
          variables: input.variables,
          status: NotificationStatus.FAILED,
          lastError: templateCheck.reason,
          failedAt: new Date(),
        },
      });
    }

    if (requiredPurpose !== null) {
      const consents = input.customerId
        ? await this.prisma.customerConsent.findMany({
            where: {
              restaurantId: input.restaurantId,
              customerId: input.customerId,
              channel: ConsentChannel.WHATSAPP,
            },
            select: { purpose: true, isGranted: true, revokedAt: true },
          })
        : [];

      const decision = evaluateCustomerConsent(consents, requiredPurpose);
      if (!decision.allowed) {
        return this.prisma.notificationLog.create({
          data: {
            restaurantId: input.restaurantId,
            branchId: input.branchId ?? null,
            customerId: input.customerId ?? null,
            idempotencyKey: input.idempotencyKey,
            eventType: input.eventType,
            category,
            channel: NotificationChannel.WHATSAPP,
            recipientPhone: input.recipientPhone,
            templateName: template.metaTemplateName,
            renderedBody,
            variables: input.variables,
            status: decision.skipStatus,
            skipReason: decision.reason,
          },
        });
      }
    }

    let createdLog;
    try {
      createdLog = await this.prisma.notificationLog.create({
        data: {
          restaurantId: input.restaurantId,
          branchId: input.branchId ?? null,
          customerId: input.customerId ?? null,
          idempotencyKey: input.idempotencyKey,
          eventType: input.eventType,
          category,
          channel: NotificationChannel.WHATSAPP,
          recipientPhone: input.recipientPhone,
          templateName: template.metaTemplateName,
          renderedBody,
          variables: input.variables,
          status: NotificationStatus.QUEUED,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const duplicate = await this.prisma.notificationLog.findUniqueOrThrow({
          where: {
            restaurantId_idempotencyKey: {
              restaurantId: input.restaurantId,
              idempotencyKey: input.idempotencyKey,
            },
          },
        });
        return duplicate;
      }
      throw error;
    }

    await this.queueService.enqueue(
      createdLog.id,
      `${input.restaurantId}_${input.idempotencyKey}`,
    );

    return createdLog;
  }

  private async dispatchQueuedJob(
    notificationLogId: string,
    attemptNumber: number,
  ): Promise<void> {
    const log = await this.prisma.notificationLog.findUnique({
      where: { id: notificationLogId },
    });
    if (!log) return;

    if (
      log.status === NotificationStatus.SENT ||
      log.status === NotificationStatus.DELIVERED ||
      log.status === NotificationStatus.READ ||
      log.status === NotificationStatus.SKIPPED_NO_CONSENT ||
      log.status === NotificationStatus.SKIPPED_OPTED_OUT
    ) {
      return;
    }

    await this.prisma.notificationLog.update({
      where: { id: log.id },
      data: { status: NotificationStatus.SENDING, attemptCount: attemptNumber },
    });

    const template = await this.resolveTemplate(log.restaurantId, log.eventType);
    const variables =
      typeof log.variables === 'object' &&
      log.variables !== null &&
      !Array.isArray(log.variables)
        ? (log.variables as Record<string, string>)
        : {};
    const bodyParameters = extractOrderedTemplateParameters(
      template.variableOrder,
      variables,
    );

    const pref = await this.prisma.notificationPreference.findFirst({
      where: {
        restaurantId: log.restaurantId,
        scopeKey: log.branchId ?? 'RESTAURANT',
      },
      select: { metaPhoneNumberId: true },
    });

    const transport = this.resolveTransport();
    try {
      const sent = await transport.sendTemplateMessage({
        toPhoneNumber: log.recipientPhone,
        templateName: log.templateName ?? template.metaTemplateName,
        languageCode: template.languageCode,
        bodyParameters,
        metaPhoneNumberId: pref?.metaPhoneNumberId ?? null,
      });

      await this.prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          status: NotificationStatus.SENT,
          providerMessageId: sent.providerMessageId,
          sentAt: new Date(),
          lastError: null,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      await this.prisma.notificationLog.update({
        where: { id: log.id },
        data: { lastError: msg.slice(0, 500) },
      });
      throw error;
    }
  }

  private async markFinalFailure(
    notificationLogId: string,
    attemptsMade: number,
    errorMessage: string,
  ): Promise<void> {
    await this.prisma.notificationLog
      .updateMany({
        where: { id: notificationLogId },
        data: {
          status: NotificationStatus.FAILED,
          attemptCount: attemptsMade,
          lastError: errorMessage.slice(0, 500),
          failedAt: new Date(),
        },
      })
      .catch((err: unknown) => {
        this.logger.error(
          `Failed updating NotificationLog final error: ${String(err)}`,
        );
      });
  }

  // --------------------------------
  // META WHATSAPP WEBHOOKS
  // --------------------------------

  verifyMetaChallenge(params: {
    mode?: string;
    token?: string;
    challenge?: string;
  }): string {
    const verifyToken = this.config.get<string>('WHATSAPP_VERIFY_TOKEN')?.trim();
    if (
      params.mode === 'subscribe' &&
      verifyToken &&
      params.token === verifyToken &&
      params.challenge
    ) {
      return params.challenge;
    }
    throw new ForbiddenException('Invalid WhatsApp webhook verification token');
  }

  async handleMetaWebhook(params: {
    rawBody: Buffer;
    signatureHeader?: string;
    body: unknown;
  }) {
    this.metaProvider.verifyWebhookSignature(
      params.rawBody,
      params.signatureHeader,
    );

    const parsed = this.metaProvider.parseWebhookPayload(params.body);

    for (const statusUpdate of parsed.statuses) {
      const now = new Date();
      if (statusUpdate.status === 'delivered') {
        await this.prisma.notificationLog.updateMany({
          where: { providerMessageId: statusUpdate.providerMessageId },
          data: { status: NotificationStatus.DELIVERED, deliveredAt: now },
        });
      } else if (statusUpdate.status === 'read') {
        await this.prisma.notificationLog.updateMany({
          where: { providerMessageId: statusUpdate.providerMessageId },
          data: { status: NotificationStatus.READ, readAt: now },
        });
      } else if (statusUpdate.status === 'failed') {
        await this.prisma.notificationLog.updateMany({
          where: { providerMessageId: statusUpdate.providerMessageId },
          data: {
            status: NotificationStatus.FAILED,
            failedAt: now,
            lastError: statusUpdate.errorMessage?.slice(0, 500) ?? 'Meta delivery failed',
          },
        });
      }
    }

    let optOutProcessedCount = 0;
    for (const msg of parsed.inboundTexts) {
      if (isWhatsAppOptOutKeyword(msg.textBody)) {
        const customers = await this.prisma.customer.findMany({
          where: {
            OR: [{ phone: msg.fromPhone }, { whatsappNumber: msg.fromPhone }],
          },
          select: { id: true, restaurantId: true },
        });
        const now = new Date();
        for (const customer of customers) {
          await this.prisma.customerConsent.updateMany({
            where: {
              restaurantId: customer.restaurantId,
              customerId: customer.id,
              channel: ConsentChannel.WHATSAPP,
            },
            data: {
              isGranted: false,
              revokedAt: now,
              source: 'WHATSAPP_STOP_KEYWORD',
            },
          });
          optOutProcessedCount++;
        }
      }
    }

    return {
      statusUpdatesProcessed: parsed.statuses.length,
      optOutProcessedCount,
    };
  }

  // --------------------------------
  // NON-BLOCKING DOMAIN HOOK TRIGGERS
  // --------------------------------

  async triggerOrderEvent(params: {
    restaurantId: string;
    branchId: string;
    orderId: string;
    orderNumber: string;
    tableNumber: string;
    customerId: string | null;
    customerWhatsapp: string | null;
    eventType:
      | typeof NotificationEventType.ORDER_CONFIRMATION
      | typeof NotificationEventType.ORDER_ACCEPTED
      | typeof NotificationEventType.ORDER_PREPARING
      | typeof NotificationEventType.ORDER_READY;
    readyInMinutes?: number;
  }): Promise<void> {
    if (!params.customerWhatsapp) return;
    try {
      const prefs = await this.getPreferencesSafe(
        params.restaurantId,
        params.branchId,
      );
      if (!prefs.whatsappEnabled) return;
      if (
        (params.eventType === NotificationEventType.ORDER_CONFIRMATION &&
          !prefs.notifyOrderConfirmation) ||
        (params.eventType === NotificationEventType.ORDER_ACCEPTED &&
          !prefs.notifyOrderAccepted) ||
        (params.eventType === NotificationEventType.ORDER_PREPARING &&
          !prefs.notifyOrderPreparing) ||
        (params.eventType === NotificationEventType.ORDER_READY &&
          !prefs.notifyOrderReady)
      ) {
        return;
      }

      await this.enqueueNotification({
        restaurantId: params.restaurantId,
        branchId: params.branchId,
        customerId: params.customerId,
        recipientPhone: params.customerWhatsapp,
        eventType: params.eventType,
        idempotencyKey: `order:${params.orderId}:${params.eventType}`,
        variables: {
          order_number: params.orderNumber,
          table: params.tableNumber,
          ready_in: String(params.readyInMinutes ?? 20),
        },
      });
    } catch (err) {
      this.logger.warn(
        `Non-blocking notification skipped for order ${params.orderId}: ${String(err)}`,
      );
    }
  }

  async triggerWaiterAlert(params: {
    restaurantId: string;
    branchId: string;
    waiterCallId: string;
    tableNumber: string;
    reason: string;
  }): Promise<void> {
    try {
      const prefs = await this.getPreferencesSafe(
        params.restaurantId,
        params.branchId,
      );
      if (!prefs.whatsappEnabled || !prefs.notifyWaiterAlert) return;
      const targetPhone = prefs.staffAlertWhatsappNumber;
      if (!targetPhone) return;

      await this.enqueueNotification({
        restaurantId: params.restaurantId,
        branchId: params.branchId,
        recipientPhone: targetPhone,
        eventType: NotificationEventType.WAITER_ALERT,
        category: NotificationCategory.STAFF_ALERT,
        idempotencyKey: `waiter_call:${params.waiterCallId}`,
        variables: {
          table: params.tableNumber,
          reason: params.reason,
        },
      });
    } catch (err) {
      this.logger.warn(
        `Non-blocking waiter alert skipped for call ${params.waiterCallId}: ${String(err)}`,
      );
    }
  }

  async triggerLowStockAlert(params: {
    restaurantId: string;
    branchId: string;
    branchName: string;
    inventoryItemId: string;
    itemName: string;
    quantity: string;
    reorderLevel: string;
    unit: string;
    dedupKey: string;
  }): Promise<void> {
    try {
      const prefs = await this.getPreferencesSafe(
        params.restaurantId,
        params.branchId,
      );
      if (!prefs.whatsappEnabled) return;
      const targetPhone =
        prefs.staffAlertWhatsappNumber ?? prefs.ownerAlertWhatsappNumber;
      if (!targetPhone) return;

      await this.enqueueNotification({
        restaurantId: params.restaurantId,
        branchId: params.branchId,
        recipientPhone: targetPhone,
        eventType: NotificationEventType.LOW_STOCK_ALERT,
        category: NotificationCategory.STAFF_ALERT,
        idempotencyKey: `low_stock:${params.dedupKey}`,
        variables: {
          branch_name: params.branchName,
          item_name: params.itemName,
          quantity: params.quantity,
          unit: params.unit,
          reorder_level: params.reorderLevel,
        },
      });
    } catch (err) {
      this.logger.warn(
        `Non-blocking low-stock alert skipped for item ${params.inventoryItemId}: ${String(err)}`,
      );
    }
  }

  async triggerDailySalesReport(params: {
    restaurantId: string;
    branchId: string;
    branchName: string;
    summaryDate: string;
    totalOrders: number;
    netCollected: string;
    grossSales: string;
  }): Promise<boolean> {
    try {
      const prefs = await this.getPreferencesSafe(
        params.restaurantId,
        params.branchId,
      );
      if (!prefs.whatsappEnabled) return false;
      const targetPhone =
        prefs.ownerAlertWhatsappNumber ?? prefs.staffAlertWhatsappNumber;
      if (!targetPhone) return false;

      await this.enqueueNotification({
        restaurantId: params.restaurantId,
        branchId: params.branchId,
        recipientPhone: targetPhone,
        eventType: NotificationEventType.DAILY_SALES_REPORT,
        category: NotificationCategory.STAFF_ALERT,
        idempotencyKey: `daily_report:${params.branchId}:${params.summaryDate}`,
        variables: {
          branch_name: params.branchName,
          summary_date: params.summaryDate,
          total_orders: String(params.totalOrders),
          net_collected: params.netCollected,
          gross_sales: params.grossSales,
        },
      });
      return true;
    } catch (err) {
      this.logger.warn(
        `Non-blocking daily sales summary WhatsApp skipped for branch ${params.branchId}: ${String(err)}`,
      );
      return false;
    }
  }

  async triggerAutoServiceRecoveryAlert(params: {
    restaurantId: string;
    branchId: string;
    branchName: string;
    feedbackId: string;
    tableNumber: string;
    rating: number;
    comment: string;
  }): Promise<boolean> {
    try {
      const prefs = await this.getPreferencesSafe(
        params.restaurantId,
        params.branchId,
      );
      if (!prefs.whatsappEnabled || !prefs.notifyServiceRecovery) return false;
      const targetPhone =
        prefs.ownerAlertWhatsappNumber ?? prefs.staffAlertWhatsappNumber;
      if (!targetPhone) return false;

      await this.enqueueNotification({
        restaurantId: params.restaurantId,
        branchId: params.branchId,
        recipientPhone: targetPhone,
        eventType: NotificationEventType.SERVICE_RECOVERY_ALERT,
        category: NotificationCategory.SERVICE_RECOVERY,
        idempotencyKey: `feedback_recovery:${params.feedbackId}`,
        variables: {
          table: params.tableNumber,
          branch_name: params.branchName,
          rating: String(params.rating),
          comment: params.comment,
        },
      });
      return true;
    } catch (err) {
      this.logger.warn(
        `Non-blocking auto service recovery alert skipped for feedback ${params.feedbackId}: ${String(err)}`,
      );
      return false;
    }
  }

  async triggerBillReady(params: {
    restaurantId: string;
    branchId: string;
    invoiceId: string;
    invoiceNumber: string;
    tableNumber: string;
    amount: string;
    customerId: string | null;
    customerPhone: string | null;
  }): Promise<void> {
    if (!params.customerPhone) return;
    try {
      const prefs = await this.getPreferencesSafe(
        params.restaurantId,
        params.branchId,
      );
      if (!prefs.whatsappEnabled || !prefs.notifyBill) return;

      await this.enqueueNotification({
        restaurantId: params.restaurantId,
        branchId: params.branchId,
        customerId: params.customerId,
        recipientPhone: params.customerPhone,
        eventType: NotificationEventType.BILL_NOTIFICATION,
        idempotencyKey: `bill:${params.invoiceId}`,
        variables: {
          invoice_number: params.invoiceNumber,
          table: params.tableNumber,
          amount: params.amount,
        },
      });
    } catch (err) {
      this.logger.warn(
        `Non-blocking bill notification skipped for invoice ${params.invoiceId}: ${String(err)}`,
      );
    }
  }

  async triggerPaymentReceiptAndFeedback(params: {
    restaurantId: string;
    branchId: string;
    restaurantName: string;
    paymentId: string;
    invoiceId: string;
    invoiceNumber: string;
    tableNumber: string;
    amount: string;
    customerId: string | null;
    customerPhone: string | null;
  }): Promise<void> {
    if (!params.customerPhone) return;
    try {
      const prefs = await this.getPreferencesSafe(
        params.restaurantId,
        params.branchId,
      );
      if (!prefs.whatsappEnabled) return;

      const receiptBase = (
        this.config.get<string>('CUSTOMER_WEB_URL') ?? 'http://localhost:5173'
      ).replace(/\/+$/, '');
      const receiptUrl = `${receiptBase}/invoices/${params.invoiceId}`;

      if (prefs.notifyPaymentReceipt) {
        await this.enqueueNotification({
          restaurantId: params.restaurantId,
          branchId: params.branchId,
          customerId: params.customerId,
          recipientPhone: params.customerPhone,
          eventType: NotificationEventType.RECEIPT_DELIVERY,
          idempotencyKey: `receipt:${params.paymentId}`,
          variables: {
            amount: params.amount,
            table: params.tableNumber,
            invoice_number: params.invoiceNumber,
            receipt_url: receiptUrl,
          },
        });
      }

      if (prefs.notifyFeedbackRequest) {
        await this.enqueueNotification({
          restaurantId: params.restaurantId,
          branchId: params.branchId,
          customerId: params.customerId,
          recipientPhone: params.customerPhone,
          eventType: NotificationEventType.FEEDBACK_REQUEST,
          idempotencyKey: `feedback_req:${params.invoiceId}`,
          variables: {
            restaurant_name: params.restaurantName,
          },
        });
      }
    } catch (err) {
      this.logger.warn(
        `Non-blocking payment receipt skipped for ${params.paymentId}: ${String(err)}`,
      );
    }
  }

  // --------------------------------
  // HELPERS
  // --------------------------------

  private resolveTransport(): WhatsAppTransport {
    const configured =
      this.config.get<string>('WHATSAPP_PROVIDER') ?? 'DEV_SANDBOX';
    if (configured === 'META_CLOUD_API') {
      return this.metaProvider;
    }
    return this.devProvider;
  }

  private async resolveTemplate(
    restaurantId: string,
    eventType: NotificationEventType,
    explicitTemplateId?: string,
  ) {
    if (explicitTemplateId) {
      const explicit = await this.prisma.notificationTemplate.findFirst({
        where: { id: explicitTemplateId, restaurantId },
      });
      if (!explicit) {
        throw new NotFoundException('Notification template not found');
      }
      return explicit;
    }

    const custom = await this.prisma.notificationTemplate.findFirst({
      where: { restaurantId, eventType, isActive: true },
      orderBy: { createdAt: 'desc' },
    });
    if (custom) return custom;

    const fallback = DEFAULT_WHATSAPP_TEMPLATES[eventType];
    return {
      ...fallback,
      languageCode: 'en',
      approvalStatus: NotificationTemplateStatus.APPROVED,
      isActive: true,
    };
  }

  private async getPreferencesSafe(restaurantId: string, branchId: string) {
    const pref = await this.prisma.notificationPreference.findFirst({
      where: {
        restaurantId,
        scopeKey: { in: [branchId, 'RESTAURANT'] },
      },
      orderBy: { branchId: 'desc' },
    });
    return (
      pref ?? {
        whatsappEnabled: true,
        notifyOrderConfirmation: true,
        notifyOrderAccepted: true,
        notifyOrderPreparing: true,
        notifyOrderReady: true,
        notifyWaiterAlert: true,
        notifyBill: true,
        notifyPaymentReceipt: true,
        notifyFeedbackRequest: true,
        notifyServiceRecovery: true,
        marketingEnabled: false,
        staffAlertWhatsappNumber: null,
        ownerAlertWhatsappNumber: null,
      }
    );
  }

  private requireBranchId(tenant: TenantContext): string {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    return tenant.branchId;
  }

  private normalizePhone(raw: string): string {
    const trimmed = raw.trim();
    return trimmed.startsWith('+') ? trimmed : `+91${trimmed}`;
  }
}
