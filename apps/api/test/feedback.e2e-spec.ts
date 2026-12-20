import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/bootstrap/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  BranchRole,
  NotificationEventType,
  ServiceRecoveryStatus,
} from '../src/generated/prisma/enums.js';

describe('Phase 13 Customer Feedback & Google Reviews (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let ownerAToken: string;
  let managerAUserId: string;
  let managerAToken: string;
  let waiterAToken: string;
  let ownerBToken: string;

  let restaurantAId: string;
  let branchAId: string;
  let restaurantBId: string;
  let branchBId: string;

  let qrTokenA: string;
  let qrTokenB: string;

  const reviewUrl = 'https://g.page/r/SpiceGardenTest/review';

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
    const password = 'FeedbackPassword#123';

    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Feedback Owner A',
        email: `fb-owner-a-${runId}@example.com`,
        password,
        restaurantName: `Spice Garden ${runId}`,
      })
      .expect(201);
    ownerAToken = regA.body.tokens.accessToken;
    restaurantAId = regA.body.restaurant.id;
    branchAId = regA.body.branch.id;
    createdUserIds.push(regA.body.user.id);
    createdRestaurantIds.push(restaurantAId);

    // Reject javascript: XSS URI on googleReviewUrl
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ googleReviewUrl: 'javascript:alert(1)' })
      .expect(400);

    // Configure valid Google Review link + owner recovery WhatsApp alerts
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ googleReviewUrl: reviewUrl })
      .expect(200);

    await request(app.getHttpServer())
      .put(`/api/v1/branches/${branchAId}/notifications/preferences`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        whatsappEnabled: true,
        notifyServiceRecovery: true,
        ownerAlertWhatsappNumber: '+919800001122',
      })
      .expect(200);

    const mgrEmail = `fb-mgr-${runId}@example.com`;
    const regMgr = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Manager Priya', email: mgrEmail, password })
      .expect(201);
    managerAToken = regMgr.body.tokens.accessToken;
    managerAUserId = regMgr.body.user.id;
    createdUserIds.push(managerAUserId);
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: mgrEmail,
        branchAssignments: [
          { branchId: branchAId, role: BranchRole.BRANCH_MANAGER },
        ],
      })
      .expect(201);

    const waiterEmail = `fb-waiter-${runId}@example.com`;
    const regWaiter = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Waiter Raj', email: waiterEmail, password })
      .expect(201);
    waiterAToken = regWaiter.body.tokens.accessToken;
    createdUserIds.push(regWaiter.body.user.id);
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: waiterEmail,
        branchAssignments: [{ branchId: branchAId, role: BranchRole.WAITER }],
      })
      .expect(201);

    const tA = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'F-01', capacity: 4 })
      .expect(201);
    qrTokenA = tA.body.activeQr.token;

    // Tenant B
    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Feedback Owner B',
        email: `fb-owner-b-${runId}@example.com`,
        password,
        restaurantName: `Other Restro ${runId}`,
      })
      .expect(201);
    ownerBToken = regB.body.tokens.accessToken;
    restaurantBId = regB.body.restaurant.id;
    branchBId = regB.body.branch.id;
    createdUserIds.push(regB.body.user.id);
    createdRestaurantIds.push(restaurantBId);

    const tB = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchBId}/tables`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ tableNumber: 'FB-99', capacity: 2 })
      .expect(201);
    qrTokenB = tB.body.activeQr.token;
  });

  afterAll(async () => {
    if (createdRestaurantIds.length > 0) {
      await prisma.notificationLog.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.customerFeedback.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.customer.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.tableQrToken.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.restaurantTable.deleteMany({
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
    await app?.close();
  });

  it('collects positive and negative feedback, enforces equal Google review invitations, triggers private owner alerts, tracks CTR, and completes service recovery workflow', async () => {
    // 1. Positive review (5 stars) -> NONE recovery, Google review invited
    const posRes = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/feedback`)
      .send({
        idempotencyKey: `fb-pos-${runId}`,
        rating: 5,
        foodRating: 5,
        serviceRating: 5,
        customerName: 'Aarav',
        customerPhone: '+919876543210',
        comment: 'Delicious food and super fast service!',
      })
      .expect(201);

    expect(posRes.body.feedback.recoveryStatus).toBe(
      ServiceRecoveryStatus.NONE,
    );
    expect(posRes.body.googleReview.enabled).toBe(true);
    expect(posRes.body.googleReview.url).toBe(reviewUrl);

    // Idempotency check
    const posDup = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/feedback`)
      .send({
        idempotencyKey: `fb-pos-${runId}`,
        rating: 5,
      })
      .expect(201);
    expect(posDup.body.isDuplicate).toBe(true);
    expect(posDup.body.feedback.id).toBe(posRes.body.feedback.id);

    // Track Google Review link click on positive review
    const clickRes = await request(app.getHttpServer())
      .post(
        `/api/v1/qr/resolve/${qrTokenA}/feedback/${posRes.body.feedback.id}/google-review-click`,
      )
      .expect(200);
    expect(clickRes.body.tracked).toBe(true);
    expect(clickRes.body.googleReviewClickedAt).toBeTruthy();

    // Cross-branch click spoof via Tenant B QR token must be rejected 404
    await request(app.getHttpServer())
      .post(
        `/api/v1/qr/resolve/${qrTokenB}/feedback/${posRes.body.feedback.id}/google-review-click`,
      )
      .expect(404);

    // 2. Negative review (2 stars) -> Equal Google Review policy STILL invites honestly + private owner alert triggered!
    const negRes = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/feedback`)
      .send({
        idempotencyKey: `fb-neg-${runId}`,
        rating: 2,
        foodRating: 2,
        serviceRating: 2,
        customerName: 'Neha',
        customerPhone: '+919876543211',
        comment: 'Starter arrived cold.',
      })
      .expect(201);

    expect(negRes.body.feedback.recoveryStatus).toBe(
      ServiceRecoveryStatus.PENDING,
    );
    expect(negRes.body.googleReview.enabled).toBe(true);
    expect(negRes.body.googleReview.url).toBe(reviewUrl);

    // Private owner recovery WhatsApp notification must be queued
    const alerts = await prisma.notificationLog.findMany({
      where: {
        restaurantId: restaurantAId,
        branchId: branchAId,
        eventType: NotificationEventType.SERVICE_RECOVERY_ALERT,
      },
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].recipientPhone).toBe('+919800001122');

    // 3. RBAC & Cross-tenant guards
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/feedback`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/feedback`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchAId}/feedback/${negRes.body.feedback.id}/recovery`,
      )
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ recoveryStatus: ServiceRecoveryStatus.IN_PROGRESS })
      .expect(403);

    // 4. Service Recovery Workflow: PENDING -> IN_PROGRESS -> RESOLVED
    await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchAId}/feedback/${negRes.body.feedback.id}/recovery`,
      )
      .set('Authorization', `Bearer ${managerAToken}`)
      .send({
        recoveryStatus: ServiceRecoveryStatus.IN_PROGRESS,
        assignedToUserId: managerAUserId,
        recoveryNotes: 'Manager contacted Neha to apologize',
      })
      .expect(200);

    const resolvedRes = await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchAId}/feedback/${negRes.body.feedback.id}/recovery`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        recoveryStatus: ServiceRecoveryStatus.RESOLVED,
        recoveryNotes: 'Issued complimentary meal voucher for next visit',
      })
      .expect(200);
    expect(resolvedRes.body.recoveryStatus).toBe(
      ServiceRecoveryStatus.RESOLVED,
    );
    expect(resolvedRes.body.resolvedAt).toBeTruthy();

    // 5. Summary & Engagement Metrics
    const summaryRes = await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/feedback/summary`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(summaryRes.body.totalCount).toBe(2);
    expect(summaryRes.body.averageRating).toBe(3.5);
    expect(summaryRes.body.recovery.resolvedCount).toBe(1);
    expect(summaryRes.body.googleReviews.invitedCount).toBe(2);
    expect(summaryRes.body.googleReviews.clickedCount).toBe(1);
    expect(summaryRes.body.googleReviews.clickThroughRatePercent).toBe(50);
  });
});
