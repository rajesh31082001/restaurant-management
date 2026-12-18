import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/bootstrap/configure-app.js';
import { PasswordHasher } from '../src/common/security/password-hasher.service.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  BranchRole,
  KitchenTicketStatus,
  OrderStatus,
  TableSessionStatus,
  TableStatus,
  WaiterCallStatus,
} from '../src/generated/prisma/enums.js';

function waitForEvent<T>(
  socket: Socket,
  event: string,
  timeoutMs = 4000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);

    const handler = (data: T) => {
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    };
    socket.on(event, handler);
  });
}

describe('Phase 8 Staff and Table Operations (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];
  const activeSockets: Socket[] = [];

  let ownerAToken: string;
  let ownerBToken: string;
  let waiterAToken: string;
  let waiterAUserId: string;
  let cashierAToken: string;
  let ownerBUserId: string;

  let restaurantAId: string;
  let restaurantBId: string;
  let branchA1Id: string;
  let branchA2Id: string;
  let branchBId: string;

  let table1Id: string;
  let qrToken1: string;
  let table2Id: string;
  let menuItemMainId: string;
  let menuItemAddonBreadId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    await app.listen(0, '127.0.0.1');

    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    prisma = app.get(PrismaService);
    const hasher = app.get(PasswordHasher);
    const password = 'StaffPassword#123';

    // Register Restaurant A
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Owner Alpha',
        email: `ops-owner-a-${runId}@example.com`,
        password,
        restaurantName: `Ops Bistro A ${runId}`,
      })
      .expect(201);
    ownerAToken = regA.body.tokens.accessToken;
    restaurantAId = regA.body.restaurant.id;
    branchA1Id = regA.body.branch.id;
    createdUserIds.push(regA.body.user.id);
    createdRestaurantIds.push(restaurantAId);

    // Create second branch under Restaurant A (Waiter A will NOT have access)
    const branchA2Res = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Airport Express', code: 'AIRPORT' })
      .expect(201);
    branchA2Id = branchA2Res.body.id;

    // Register Restaurant B
    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Owner Beta',
        email: `ops-owner-b-${runId}@example.com`,
        password,
        restaurantName: `Ops Bistro B ${runId}`,
      })
      .expect(201);
    ownerBToken = regB.body.tokens.accessToken;
    ownerBUserId = regB.body.user.id;
    restaurantBId = regB.body.restaurant.id;
    branchBId = regB.body.branch.id;
    createdUserIds.push(ownerBUserId);
    createdRestaurantIds.push(restaurantBId);

    // Waiter assigned ONLY to branchA1
    const waiterEmail = `ops-waiter-${runId}@example.com`;
    const regWaiter = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Waiter Arjun',
        email: waiterEmail,
        password,
      })
      .expect(201);
    waiterAUserId = regWaiter.body.user.id;
    waiterAToken = regWaiter.body.tokens.accessToken;
    createdUserIds.push(waiterAUserId);

    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: waiterEmail,
        branchAssignments: [{ branchId: branchA1Id, role: BranchRole.WAITER }],
      })
      .expect(201);

    // Cashier assigned ONLY to branchA1
    const cashierEmail = `ops-cashier-${runId}@example.com`;
    const regCashier = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Cashier Meera',
        email: cashierEmail,
        password,
      })
      .expect(201);
    cashierAToken = regCashier.body.tokens.accessToken;
    createdUserIds.push(regCashier.body.user.id);

    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: cashierEmail,
        branchAssignments: [{ branchId: branchA1Id, role: BranchRole.CASHIER }],
      })
      .expect(201);

    // Verify password hashing utility remains untouched
    expect(hasher).toBeDefined();

    // Create default kitchen station & two menu items
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/kitchen/stations`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Main Kitchen', code: 'MAIN', isDefault: true })
      .expect(201);

    const cat = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Mains' })
      .expect(201);

    const item1 = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId: cat.body.id,
        name: 'Dal Makhani',
        basePrice: 280,
        isPublished: true,
      })
      .expect(201);
    menuItemMainId = item1.body.id;

    const item2 = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId: cat.body.id,
        name: 'Garlic Naan',
        basePrice: 70,
        isPublished: true,
      })
      .expect(201);
    menuItemAddonBreadId = item2.body.id;

    const t1 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'T-01', capacity: 4 })
      .expect(201);
    table1Id = t1.body.id;
    qrToken1 = t1.body.activeQr.token;

    const t2 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'T-02', capacity: 2 })
      .expect(201);
    table2Id = t2.body.id;
  });

  afterAll(async () => {
    for (const sock of activeSockets) {
      if (sock.connected) sock.disconnect();
    }
    if (createdRestaurantIds.length > 0) {
      await prisma.notificationLog.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.kitchenTicket.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.kitchenStation.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.waiterCall.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.order.deleteMany({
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

  it('enforces branch isolation for staff roles across branches and tenants', async () => {
    // Waiter assigned to branchA1 only cannot read branchA2 or Restaurant B
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/tables`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/tables`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchBId}/waiter-calls`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/waiter-calls`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(403);
  });

  it('handles waiter calls real-time, waiter assignment, multiple orders + add items, serving, cashier completion, and safe closing', async () => {
    // Connect waiter socket to branchA1
    const waiterSocket = io(baseUrl, {
      transports: ['websocket'],
      auth: { token: waiterAToken },
    });
    activeSockets.push(waiterSocket);
    await waitForEvent(waiterSocket, 'connect');
    const joinRes = await waiterSocket.emitWithAck('join_branch', {
      branchId: branchA1Id,
    });
    expect(joinRes.ok).toBe(true);

    // 1. Customer opens QR session via waiter-call -> socket gets waiter_call.created
    const callCreatedPromise = waitForEvent<{
      payload: { id: string; status: WaiterCallStatus; reason: string };
    }>(waiterSocket, 'waiter_call.created');

    const callRes = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken1}/waiter-call`)
      .send({ reason: 'Need extra plates' })
      .expect(201);

    const waiterCallId = callRes.body.id as string;
    const sessionId = callRes.body.tableSessionId as string;

    const callEvent = await callCreatedPromise;
    expect(callEvent.payload.id).toBe(waiterCallId);

    // Acknowledge then resolve waiter call
    const ackRes = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/waiter-calls/${waiterCallId}/acknowledge`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .expect(200);
    expect(ackRes.body.status).toBe(WaiterCallStatus.ACKNOWLEDGED);

    const resolvedCallRes = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/waiter-calls/${waiterCallId}/resolve`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .expect(200);
    expect(resolvedCallRes.body.status).toBe(WaiterCallStatus.RESOLVED);

    // 2. List assignable waiters and assign Waiter Arjun (blocking cross-tenant ownerBUserId)
    const assignableRes = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/staff/waiters`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .expect(200);
    expect(
      assignableRes.body.some(
        (w: { userId: string }) => w.userId === waiterAUserId,
      ),
    ).toBe(true);

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/sessions/${sessionId}/assign-waiter`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .send({ assignedWaiterId: ownerBUserId })
      .expect(400);

    const assignedRes = await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/sessions/${sessionId}/assign-waiter`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .send({ assignedWaiterId: waiterAUserId })
      .expect(200);
    expect(assignedRes.body.assignedWaiterId).toBe(waiterAUserId);

    // 3. Multiple orders in one table session (QR order + Staff order) & Add items to existing order
    const qrOrderRes = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken1}/orders`)
      .send({
        idempotencyKey: `qr-ord-${runId}`,
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: menuItemMainId, quantity: 1 }],
      })
      .expect(201);
    const order1Id = qrOrderRes.body.order.id as string;
    expect(qrOrderRes.body.order.totalAmount).toBe('280.00');

    // Accept Order 1 and advance kitchen preparation -> READY -> SERVED
    const accepted1 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/orders/${order1Id}/accept`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({})
      .expect(200);
    const ticket1Id = accepted1.body.kitchenTicket.id as string;

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/kitchen/tickets/${ticket1Id}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: KitchenTicketStatus.PREPARING })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/kitchen/tickets/${ticket1Id}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: KitchenTicketStatus.READY })
      .expect(200);

    // Add 2 Garlic Naans to Order 1 while READY -> creates supplemental PENDING kitchen ticket + updates total (280 + 140 = 420.00)
    const addItemsRes = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/orders/${order1Id}/items`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .send({
        items: [{ menuItemId: menuItemAddonBreadId, quantity: 2 }],
        notes: 'Guest added 2 garlic naans',
      })
      .expect(200);
    expect(addItemsRes.body.totalAmount).toBe('420.00');
    expect(addItemsRes.body.items).toHaveLength(2);
    expect(addItemsRes.body.kitchenTickets).toHaveLength(2);

    // Place a second order on the SAME session by Waiter
    const staffOrderRes = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/orders`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .send({
        tableId: table1Id,
        idempotencyKey: `staff-ord-${runId}`,
        items: [{ menuItemId: menuItemAddonBreadId, quantity: 1 }],
      })
      .expect(201);
    const order2Id = staffOrderRes.body.order.id as string;
    expect(staffOrderRes.body.order.tableSessionId).toBe(sessionId);
    expect(staffOrderRes.body.order.totalAmount).toBe('70.00');

    // Inspect detailed table session -> 2 orders, billTotal 490.00
    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .expect(200);
    expect(detailRes.body.summary.ordersCount).toBe(2);
    expect(detailRes.body.summary.billTotal).toBe('490.00');
    expect(detailRes.body.summary.canCloseNormally).toBe(false);

    // Request bill
    const billRes = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/sessions/${sessionId}/request-bill`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .send({ notes: 'Guest asked for final check' })
      .expect(200);
    expect(billRes.body.status).toBe(TableSessionStatus.BILL_REQUESTED);

    // 4. Safe table closing blocks unresolved obligations unless authorized
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/sessions/${sessionId}/close`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .send({})
      .expect(409);

    // Waiter CANNOT force-close (lacks billing:manage)
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/sessions/${sessionId}/close`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .send({ force: true, forceReason: 'Waiter trying to override' })
      .expect(403);

    // Serve order 1 (Waiter) & cancel order 2 (Owner/Waiter), then Cashier completes order 1
    const servedOrder1 = await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/orders/${order1Id}/status`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .send({ status: OrderStatus.SERVED })
      .expect(200);
    expect(servedOrder1.body.status).toBe(OrderStatus.SERVED);

    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/orders/${order2Id}/cancel`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .send({ reason: 'Guest changed mind' })
      .expect(200);

    // Still blocked while Order 1 is SERVED (not yet COMPLETED)
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/sessions/${sessionId}/close`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({})
      .expect(409);

    // Cashier completes Order 1 (settled) -> close succeeds cleanly and table returns to AVAILABLE
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/orders/${order1Id}/status`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({ status: OrderStatus.COMPLETED })
      .expect(200);

    const closedOk = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/sessions/${sessionId}/close`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({ notes: 'Settled by Cashier' })
      .expect(200);
    expect(closedOk.body.status).toBe(TableSessionStatus.CLOSED);

    const tableAfter = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/tables/${table1Id}`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .expect(200);
    expect(tableAfter.body.status).toBe(TableStatus.AVAILABLE);

    // 5. Authorized manager/cashier force-close on Table 2 with unresolved order succeeds & audits
    const staffOrder2 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/orders`)
      .set('Authorization', `Bearer ${waiterAToken}`)
      .send({
        tableId: table2Id,
        idempotencyKey: `staff-force-${runId}`,
        items: [{ menuItemId: menuItemAddonBreadId, quantity: 1 }],
      })
      .expect(201);
    const session2Id = staffOrder2.body.order.tableSessionId as string;

    const forceClosed = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/sessions/${session2Id}/close`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ force: true, forceReason: 'Walked out / comped by manager' })
      .expect(200);
    expect(forceClosed.body.status).toBe(TableSessionStatus.CLOSED);
    expect(forceClosed.body.forced).toBe(true);
  });
});
