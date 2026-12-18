import { createHmac, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/bootstrap/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  ConsentPurpose,
  NotificationEventType,
  NotificationStatus,
  PaymentMethod,
} from '../src/generated/prisma/enums.js';
import { DevWhatsAppProvider } from '../src/modules/integrations/whatsapp/dev-whatsapp.provider.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';

async function waitUntil(
  predicate: () => Promise<boolean>,
  timeoutMs = 8000,
  intervalMs = 150,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('Timed out waiting for condition in WhatsApp e2e test');
}

describe('Phase 10 WhatsApp Business Automation (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let devWhatsApp: DevWhatsAppProvider;
  let notificationsService: NotificationsService;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let ownerAToken: string;
  let ownerBToken: string;
  let restaurantAId: string;
  let restaurantBId: string;
  let branchAId: string;
  let branchBId: string;

  let menuItemId: string;
  let qrToken1: string;

  const guestPhoneA = `+91987650${String(Math.floor(1000 + Math.random() * 8999))}`;
  const guestPhoneB = `+91987651${String(Math.floor(1000 + Math.random() * 8999))}`;
  const staffPhone = '+919900112233';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({
      rawBody: true,
    });
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    devWhatsApp = app.get(DevWhatsAppProvider);
    notificationsService = app.get(NotificationsService);
    devWhatsApp.clearOutbox();

    const password = 'NotifyPassword#123';

    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'WA Owner A',
        email: `wa-owner-a-${runId}@example.com`,
        password,
        restaurantName: `WA Kitchen A ${runId}`,
      })
      .expect(201);
    ownerAToken = regA.body.tokens.accessToken;
    restaurantAId = regA.body.restaurant.id;
    branchAId = regA.body.branch.id;
    createdUserIds.push(regA.body.user.id);
    createdRestaurantIds.push(restaurantAId);

    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'WA Owner B',
        email: `wa-owner-b-${runId}@example.com`,
        password,
        restaurantName: `WA Kitchen B ${runId}`,
      })
      .expect(201);
    ownerBToken = regB.body.tokens.accessToken;
    restaurantBId = regB.body.restaurant.id;
    branchBId = regB.body.branch.id;
    createdUserIds.push(regB.body.user.id);
    createdRestaurantIds.push(restaurantBId);

    await request(app.getHttpServer())
      .put(`/api/v1/branches/${branchAId}/notifications/preferences`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        whatsappEnabled: true,
        marketingEnabled: true,
        staffAlertWhatsappNumber: staffPhone,
      })
      .expect(200);

    const cat = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Curries' })
      .expect(201);

    const item = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId: cat.body.id,
        name: 'Butter Paneer',
        basePrice: 350,
        isPublished: true,
      })
      .expect(201);
    menuItemId = item.body.id;

    const tbl = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'W-01', capacity: 4 })
      .expect(201);
    qrToken1 = tbl.body.activeQr.token;
  });

  afterAll(async () => {
    devWhatsApp.setSimulatedFailurePhone(null);
    if (createdRestaurantIds.length > 0) {
      await prisma.notificationLog.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.notificationTemplate.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.notificationPreference.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.kitchenTicket.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.waiterCall.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.payment.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.order.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.invoice.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.customer.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.tableSession.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.tableQrToken.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.restaurantTable.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.menuItem.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.menuCategory.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.branchMembership.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.membership.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.branch.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.restaurant.deleteMany({
        where: { id: { in: createdRestaurantIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await app.close();
  });

  it('delivers order/waiter/payment utility notifications asynchronously via BullMQ, enforces deduplication, and isolates tenants', async () => {
    // 1. Place order with opted-in customer + marketing opt-in for guestPhoneA
    const orderRes = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken1}/orders`)
      .send({
        idempotencyKey: `wa-ord-${runId}`,
        customerName: 'Kavya',
        whatsappNumber: guestPhoneA,
        whatsappOrderUpdatesConsent: true,
        whatsappMarketingConsent: true,
        items: [{ menuItemId, quantity: 1 }],
      })
      .expect(201);
    const orderId = orderRes.body.order.id as string;
    const sessionId = orderRes.body.order.tableSessionId as string;

    // Wait for BullMQ worker to dispatch ORDER_CONFIRMATION -> SENT
    await waitUntil(async () => {
      const log = await prisma.notificationLog.findFirst({
        where: {
          restaurantId: restaurantAId,
          eventType: NotificationEventType.ORDER_CONFIRMATION,
          status: NotificationStatus.SENT,
        },
      });
      return Boolean(log);
    });

    // Duplicate enqueue with identical idempotencyKey must NOT queue/send twice
    await notificationsService.enqueueNotification({
      restaurantId: restaurantAId,
      branchId: branchAId,
      recipientPhone: guestPhoneA,
      eventType: NotificationEventType.ORDER_CONFIRMATION,
      idempotencyKey: `order:${orderId}:ORDER_CONFIRMATION`,
      variables: { order_number: 'DUP', table: 'W-01', ready_in: '20' },
    });
    const orderConfLogs = await prisma.notificationLog.findMany({
      where: {
        restaurantId: restaurantAId,
        idempotencyKey: `order:${orderId}:ORDER_CONFIRMATION`,
      },
    });
    expect(orderConfLogs).toHaveLength(1);
    expect(orderConfLogs[0].providerMessageId).toBeTruthy();

    // 2. Accept -> Preparing -> Ready -> Waiter Call -> Bill & Cash Receipt
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/orders/${orderId}/accept`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ estimatedPrepMinutes: 15 })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchAId}/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'PREPARING' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchAId}/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'READY' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken1}/waiter-call`)
      .send({ reason: 'Water bottle' })
      .expect(201);

    const invRes = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/invoices/from-session/${sessionId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({})
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/invoices/${invRes.body.id}/payments`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        idempotencyKey: `wa-pay-${runId}`,
        method: PaymentMethod.CASH,
        confirmImmediately: true,
      })
      .expect(201);

    await waitUntil(async () => {
      const logs = await prisma.notificationLog.findMany({
        where: {
          restaurantId: restaurantAId,
          status: NotificationStatus.SENT,
        },
        select: { eventType: true },
      });
      const types = new Set(logs.map((l) => l.eventType));
      return (
        types.has(NotificationEventType.ORDER_ACCEPTED) &&
        types.has(NotificationEventType.ORDER_PREPARING) &&
        types.has(NotificationEventType.ORDER_READY) &&
        types.has(NotificationEventType.WAITER_ALERT) &&
        types.has(NotificationEventType.RECEIPT_DELIVERY) &&
        types.has(NotificationEventType.FEEDBACK_REQUEST)
      );
    });

    // Tenant B cannot read Restaurant A logs or preferences
    expect(branchBId).toBeDefined();
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/notifications/logs`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(403);
  });

  it('respects marketing opt-in/opt-out, processes Meta status & STOP webhooks, and records retries/failures', async () => {
    // Guest B orders WITHOUT marketing consent (utility only)
    await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken1}/orders`)
      .send({
        idempotencyKey: `wa-ord-b-${runId}`,
        customerName: 'Vikram',
        whatsappNumber: guestPhoneB,
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId, quantity: 1 }],
      })
      .expect(201);

    // Campaign 1: Guest A receives it (marketing=true); Guest B skipped (SKIPPED_NO_CONSENT)
    const camp1 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/notifications/campaigns`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        idempotencyKey: `camp-1-${runId}`,
        offerMessage: 'Flat 20% off tonight!',
      })
      .expect(201);

    expect(camp1.body.queuedCount).toBe(1);
    expect(camp1.body.skippedNoConsentCount).toBe(1);

    await waitUntil(async () => {
      const sentPromo = await prisma.notificationLog.findFirst({
        where: {
          restaurantId: restaurantAId,
          recipientPhone: guestPhoneA,
          eventType: NotificationEventType.PROMOTIONAL_CAMPAIGN,
          status: NotificationStatus.SENT,
        },
      });
      return Boolean(sentPromo);
    });

    const promoLog = await prisma.notificationLog.findFirstOrThrow({
      where: {
        restaurantId: restaurantAId,
        recipientPhone: guestPhoneA,
        eventType: NotificationEventType.PROMOTIONAL_CAMPAIGN,
      },
    });

    // Meta Webhook: tampered signature rejected (401); valid signature updates status to DELIVERED + handles STOP opt-out
    const webhookBody = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  { id: promoLog.providerMessageId, status: 'delivered' },
                ],
                messages: [
                  {
                    id: `wamid.in.${runId}`,
                    from: guestPhoneA.replace(/^\+/, ''),
                    type: 'text',
                    text: { body: 'STOP' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    await request(app.getHttpServer())
      .post('/api/v1/webhooks/whatsapp')
      .set('Content-Type', 'application/json')
      .set('x-hub-signature-256', `sha256=${'0'.repeat(64)}`)
      .send(webhookBody)
      .expect(401);

    const sig =
      'sha256=' +
      createHmac('sha256', 'test_only_whatsapp_app_secret_32')
        .update(webhookBody)
        .digest('hex');

    const whRes = await request(app.getHttpServer())
      .post('/api/v1/webhooks/whatsapp')
      .set('Content-Type', 'application/json')
      .set('x-hub-signature-256', sig)
      .send(webhookBody)
      .expect(200);
    expect(whRes.body.statusUpdatesProcessed).toBe(1);
    expect(whRes.body.optOutProcessedCount).toBe(1);

    const deliveredLog = await prisma.notificationLog.findUniqueOrThrow({
      where: { id: promoLog.id },
    });
    expect(deliveredLog.status).toBe(NotificationStatus.DELIVERED);

    // Campaign 2 after Guest A sent STOP -> Guest A must be SKIPPED_OPTED_OUT (0 queued!)
    const camp2 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/notifications/campaigns`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        idempotencyKey: `camp-2-${runId}`,
        offerMessage: 'Weekend brunch combo!',
      })
      .expect(201);
    expect(camp2.body.queuedCount).toBe(0);
    expect(camp2.body.skippedOptOutCount).toBe(1);
    expect(camp2.body.skippedNoConsentCount).toBe(1);

    // Also verify QR self-service opt-in/opt-out works cleanly
    const qrOpt = await request(app.getHttpServer())
      .patch(`/api/v1/qr/resolve/${qrToken1}/consents`)
      .send({
        phone: guestPhoneB,
        purpose: ConsentPurpose.MARKETING,
        isGranted: true,
      })
      .expect(200);
    expect(qrOpt.body.isGranted).toBe(true);

    // Verify BullMQ retry & final failure recording when provider fails persistently
    devWhatsApp.setSimulatedFailurePhone(staffPhone);
    const failedAlert = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/notifications/service-recovery-alert`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        tableNumber: 'W-01',
        rating: 2,
        comment: 'Starter delayed',
        recipientPhone: staffPhone,
      })
      .expect(201);

    await waitUntil(async () => {
      const updated = await prisma.notificationLog.findUnique({
        where: { id: failedAlert.body.id },
      });
      return (
        updated?.status === NotificationStatus.FAILED &&
        (updated.attemptCount ?? 0) >= 3
      );
    }, 10000);
    devWhatsApp.setSimulatedFailurePhone(null);
  });
});
