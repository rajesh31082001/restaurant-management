import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/bootstrap/configure-app.js';
import { PasswordHasher } from '../src/common/security/password-hasher.service.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { TableSessionStatus, TableStatus } from '../src/generated/prisma/enums.js';

describe('Phase 5 Table Management & QR System (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let ownerAToken: string;
  let ownerBToken: string;
  let restaurantAId: string;
  let restaurantBId: string;
  let branchA1Id: string;
  let branchB1Id: string;

  let table1Id: string;
  let initialQrToken: string;
  let initialQrTokenId: string;
  let regeneratedQrToken: string;
  let regeneratedQrTokenId: string;
  let activeSessionId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PasswordHasher)
      .useValue(
        new PasswordHasher({ memoryCost: 1024, timeCost: 1, parallelism: 1 }),
      )
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (createdRestaurantIds.length > 0) {
      await prisma.tableSession.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.tableQrToken.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.restaurantTable.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.branch.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.membership.deleteMany({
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

  it('creates tables with unguessable QR tokens, enforces unique tableNumber per branch, and serves printable QR codes', async () => {
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Table Owner A',
        email: `p5-owner-a-${runId}@example.com`,
        password: 'OwnerAPassword#123',
        restaurantName: `QR Bistro ${runId}`,
      })
      .expect(201);

    ownerAToken = regA.body.tokens.accessToken;
    restaurantAId = regA.body.restaurant.id;
    branchA1Id = regA.body.branch.id;
    createdUserIds.push(regA.body.user.id);
    createdRestaurantIds.push(restaurantAId);

    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Table Owner B',
        email: `p5-owner-b-${runId}@example.com`,
        password: 'OwnerBPassword#123',
        restaurantName: `Other Bistro ${runId}`,
      })
      .expect(201);

    ownerBToken = regB.body.tokens.accessToken;
    restaurantBId = regB.body.restaurant.id;
    branchB1Id = regB.body.branch.id;
    createdUserIds.push(regB.body.user.id);
    createdRestaurantIds.push(restaurantBId);

    const t1 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        tableNumber: 'T-01',
        label: 'Window Table',
        capacity: 4,
        floorArea: 'Ground Floor',
      })
      .expect(201);

    table1Id = t1.body.id;
    initialQrToken = t1.body.activeQr.token;
    initialQrTokenId = t1.body.activeQr.id;
    expect(initialQrToken).toMatch(/^tq_[A-Za-z0-9_-]{32}$/);

    // Duplicate tableNumber in same branch fails with 409
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'T-01', capacity: 2 })
      .expect(409);

    // Same tableNumber in Restaurant B's branch succeeds
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchB1Id}/tables`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ tableNumber: 'T-01', capacity: 2 })
      .expect(201);

    // Edit table details
    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/tables/${table1Id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ label: 'Patio Corner', capacity: 6 })
      .expect(200);
    expect(updated.body.label).toBe('Patio Corner');
    expect(updated.body.capacity).toBe(6);

    // Download printable QR PNG & SVG
    const qrJson = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/tables/${table1Id}/qr`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(qrJson.body.dataUrl).toMatch(/^data:image\/png;base64,/);

    const pngRes = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/tables/${table1Id}/qr/download?format=png`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(pngRes.headers['content-type']).toContain('image/png');

    const svgRes = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/tables/${table1Id}/qr/download?format=svg`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(svgRes.headers['content-type']).toContain('image/svg+xml');
  });

  it('resolves valid QR tokens, manages table sessions, and rejects regenerated/deactivated/expired tokens', async () => {
    // Public QR resolve identifies exact restaurant, branch, and table
    const resolved = await request(app.getHttpServer())
      .get(`/api/v1/qr/resolve/${initialQrToken}`)
      .expect(200);

    expect(resolved.body.restaurant.id).toBe(restaurantAId);
    expect(resolved.body.branch.id).toBe(branchA1Id);
    expect(resolved.body.table.id).toBe(table1Id);
    expect(resolved.body.activeSession).toBeNull();

    // Open session via QR scan and verify second scan joins same session
    const sess1 = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${initialQrToken}/session`)
      .send({ guestCount: 3 })
      .expect(200);

    activeSessionId = sess1.body.session.id;
    expect(sess1.body.session.status).toBe(TableSessionStatus.OPEN);
    expect(sess1.body.table.status).toBe(TableStatus.OCCUPIED);

    const sess2 = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${initialQrToken}/session`)
      .send({ guestCount: 4 })
      .expect(200);
    expect(sess2.body.session.id).toBe(activeSessionId);

    // Regenerate QR token -> old token rejected, new token resolves
    const regen = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/tables/${table1Id}/qr/regenerate`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({})
      .expect(201);

    regeneratedQrToken = regen.body.token;
    regeneratedQrTokenId = regen.body.tokenId;
    expect(regeneratedQrToken).not.toBe(initialQrToken);
    expect(regeneratedQrTokenId).not.toBe(initialQrTokenId);

    await request(app.getHttpServer())
      .get(`/api/v1/qr/resolve/${initialQrToken}`)
      .expect(404);

    const resolvedNew = await request(app.getHttpServer())
      .get(`/api/v1/qr/resolve/${regeneratedQrToken}`)
      .expect(200);
    expect(resolvedNew.body.activeSession.id).toBe(activeSessionId);

    // Deactivate new token -> rejected with 404, then reactivate -> resolves again
    await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchA1Id}/tables/${table1Id}/qr/${regeneratedQrTokenId}/status`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ isActive: false })
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/qr/resolve/${regeneratedQrToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchA1Id}/tables/${table1Id}/qr/${regeneratedQrTokenId}/status`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ isActive: true })
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/qr/resolve/${regeneratedQrToken}`)
      .expect(200);

    // Expired token is rejected
    await prisma.tableQrToken.update({
      where: { id: regeneratedQrTokenId },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });
    await request(app.getHttpServer())
      .get(`/api/v1/qr/resolve/${regeneratedQrToken}`)
      .expect(404);

    // Staff closes active session -> table resets to AVAILABLE
    const closed = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/sessions/${activeSessionId}/close`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ notes: 'Guests departed' })
      .expect(200);
    expect(closed.body.status).toBe(TableSessionStatus.CLOSED);

    const tableAfter = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/tables/${table1Id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(tableAfter.body.status).toBe(TableStatus.AVAILABLE);
    expect(tableAfter.body.activeSession).toBeNull();
  });

  it('blocks cross-tenant table and QR management', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/tables`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/tables/${table1Id}/qr/regenerate`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({})
      .expect(403);

    // Owner B cannot inspect Owner A's table via Branch B
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchB1Id}/tables/${table1Id}`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(404);
  });
});
