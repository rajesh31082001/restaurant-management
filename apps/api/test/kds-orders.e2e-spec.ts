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
  OrderItemStatus,
  OrderStatus,
} from '../src/generated/prisma/enums.js';

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 4000): Promise<T> {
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

describe('Phase 7 Order Management & Kitchen Display System (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let ownerAToken: string;
  let ownerBToken: string;
  let kitchenAToken: string;
  let restaurantAId: string;
  let restaurantBId: string;
  let branchAId: string;
  let branchBId: string;
  let qrTokenA: string;
  let itemAId: string;
  let stationMainId: string;
  let stationGrillId: string;

  const activeSockets: Socket[] = [];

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
    await app.listen(0, '127.0.0.1');

    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    for (const s of activeSockets) {
      s.disconnect();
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

  it('sets up restaurants, kitchen staff, stations, menu item, and table QR', async () => {
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'KDS Owner A',
        email: `p7-owner-a-${runId}@example.com`,
        password: 'OwnerAPassword#123',
        restaurantName: `KDS Restro ${runId}`,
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
        name: 'KDS Owner B',
        email: `p7-owner-b-${runId}@example.com`,
        password: 'OwnerBPassword#123',
        restaurantName: `KDS Other ${runId}`,
      })
      .expect(201);

    ownerBToken = regB.body.tokens.accessToken;
    restaurantBId = regB.body.restaurant.id;
    branchBId = regB.body.branch.id;
    createdUserIds.push(regB.body.user.id);
    createdRestaurantIds.push(restaurantBId);

    // Register kitchen user and assign KITCHEN role on branchA
    const kitchenEmail = `p7-chef-${runId}@example.com`;
    const regChef = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Head Chef',
        email: kitchenEmail,
        password: 'ChefPassword#123',
      })
      .expect(201);

    kitchenAToken = regChef.body.tokens.accessToken;
    createdUserIds.push(regChef.body.user.id);

    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: kitchenEmail,
        branchAssignments: [{ branchId: branchAId, role: BranchRole.KITCHEN }],
      })
      .expect(201);

    // Create kitchen stations
    const stMain = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/kitchen/stations`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Main Kitchen', code: 'MAIN', isDefault: true })
      .expect(201);
    stationMainId = stMain.body.id;

    const stGrill = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/kitchen/stations`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Tandoor Grill', code: 'GRILL' })
      .expect(201);
    stationGrillId = stGrill.body.id;

    // Menu category + item
    const cat = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Grill' })
      .expect(201);

    const item = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId: cat.body.id,
        name: 'Tandoori Chicken',
        basePrice: 360,
        prepTimeMinutes: 18,
        isPublished: true,
      })
      .expect(201);
    itemAId = item.body.id;

    const table = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'T-09', capacity: 4 })
      .expect(201);
    qrTokenA = table.body.activeQr.token;
  });

  it('streams real-time orders to authorized branch sockets, isolates cross-tenant rooms, and runs full KDS lifecycle', async () => {
    // 1. Unauthenticated socket is rejected
    const unauthSocket = io(baseUrl, { transports: ['websocket'] });
    activeSockets.push(unauthSocket);
    await new Promise<void>((resolve) => {
      unauthSocket.on('disconnect', () => resolve());
      unauthSocket.on('connect_error', () => resolve());
      setTimeout(resolve, 1500);
    });
    expect(unauthSocket.connected).toBe(false);

    // 2. Chef A connects and joins branchA, and tries branchB (blocked)
    const chefSocket = io(baseUrl, {
      transports: ['websocket'],
      auth: { token: kitchenAToken },
    });
    activeSockets.push(chefSocket);
    await waitForEvent(chefSocket, 'connect');

    const crossJoin = await chefSocket.emitWithAck('join_branch', {
      branchId: branchBId,
    });
    expect(crossJoin.ok).toBe(false);

    const joinA = await chefSocket.emitWithAck('join_branch', {
      branchId: branchAId,
    });
    expect(joinA.ok).toBe(true);

    // Owner B joins branchB to ensure cross-tenant isolation on emits
    const ownerBSocket = io(baseUrl, {
      transports: ['websocket'],
      auth: { token: ownerBToken },
    });
    activeSockets.push(ownerBSocket);
    await waitForEvent(ownerBSocket, 'connect');
    const joinB = await ownerBSocket.emitWithAck('join_branch', {
      branchId: branchBId,
    });
    expect(joinB.ok).toBe(true);

    let ownerBReceivedAOrder = false;
    ownerBSocket.on('order.created', () => {
      ownerBReceivedAOrder = true;
    });

    // 3. Customer places order -> Chef receives order.created immediately
    const orderCreatedPromise = waitForEvent<{
      eventId: string;
      payload: { id: string; specialInstructions: string; status: string };
    }>(chefSocket, 'order.created');

    const placedRes = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey: `kds-order-1-${runId}`,
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        specialInstructions: 'No onions, extra crisp',
        items: [
          {
            menuItemId: itemAId,
            quantity: 1,
            specialInstructions: 'No onions',
          },
        ],
      })
      .expect(201);

    const orderId = placedRes.body.order.id as string;
    const createdEvent = await orderCreatedPromise;
    expect(createdEvent.eventId).toBeTypeOf('string');
    expect(createdEvent.payload.id).toBe(orderId);
    expect(createdEvent.payload.specialInstructions).toBe(
      'No onions, extra crisp',
    );
    expect(ownerBReceivedAOrder).toBe(false);

    // 4. Chef accepts order -> KitchenTicket created on default MAIN station
    const ticketCreatedPromise = waitForEvent<{
      payload: { id: string; stationId: string; status: string };
    }>(chefSocket, 'kitchen.ticket.created');

    const acceptRes = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/orders/${orderId}/accept`)
      .set('Authorization', `Bearer ${kitchenAToken}`)
      .send({ estimatedPrepMinutes: 18 })
      .expect(200);

    expect(acceptRes.body.order.status).toBe(OrderStatus.ACCEPTED);
    expect(acceptRes.body.kitchenTicket.stationId).toBe(stationMainId);

    const ticketId = acceptRes.body.kitchenTicket.id as string;
    const ticketItemId = acceptRes.body.kitchenTicket.items[0].id as string;
    const ticketEvt = await ticketCreatedPromise;
    expect(ticketEvt.payload.id).toBe(ticketId);

    // Reassign ticket to Tandoor Grill station
    const reassigned = await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchAId}/kitchen/tickets/${ticketId}/assign-station`,
      )
      .set('Authorization', `Bearer ${kitchenAToken}`)
      .send({ stationId: stationGrillId })
      .expect(200);
    expect(reassigned.body.stationId).toBe(stationGrillId);

    // 5. Chef marks item PREPARING -> ticket & order roll up to PREPARING
    const prepRes = await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchAId}/kitchen/tickets/${ticketId}/items/${ticketItemId}/status`,
      )
      .set('Authorization', `Bearer ${kitchenAToken}`)
      .send({ status: OrderItemStatus.PREPARING })
      .expect(200);
    expect(prepRes.body.status).toBe(KitchenTicketStatus.PREPARING);
    expect(prepRes.body.order.status).toBe(OrderStatus.PREPARING);

    // 6. Chef marks item READY -> ticket & order roll up to READY
    const readyRes = await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchAId}/kitchen/tickets/${ticketId}/items/${ticketItemId}/status`,
      )
      .set('Authorization', `Bearer ${kitchenAToken}`)
      .send({ status: OrderItemStatus.READY })
      .expect(200);
    expect(readyRes.body.status).toBe(KitchenTicketStatus.READY);
    expect(readyRes.body.order.status).toBe(OrderStatus.READY);

    // 7. Reconnecting client receives current READY order in kds_snapshot
    const reconnectSocket = io(baseUrl, {
      transports: ['websocket'],
      auth: { token: ownerAToken },
    });
    activeSockets.push(reconnectSocket);
    await waitForEvent(reconnectSocket, 'connect');
    const snapshotAck = await reconnectSocket.emitWithAck('join_branch', {
      branchId: branchAId,
    });
    expect(snapshotAck.ok).toBe(true);
    expect(
      snapshotAck.snapshot.activeOrders.some(
        (o: { id: string; status: string }) =>
          o.id === orderId && o.status === OrderStatus.READY,
      ),
    ).toBe(true);

    // 8. Kitchen cannot cancel; Owner/Manager transitions READY -> SERVED -> COMPLETED
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${kitchenAToken}`)
      .send({ reason: 'Unauthorized attempt' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchAId}/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: OrderStatus.SERVED })
      .expect(200);

    const completed = await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchAId}/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: OrderStatus.COMPLETED })
      .expect(200);
    expect(completed.body.status).toBe(OrderStatus.COMPLETED);
    expect(completed.body.statusHistory.length).toBeGreaterThanOrEqual(6);

    // Invalid transition after COMPLETED fails with 400
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchAId}/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: OrderStatus.PREPARING })
      .expect(400);

    // Completed order history query
    const historyRes = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/orders?status=COMPLETED`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(
      historyRes.body.items.some((o: { id: string }) => o.id === orderId),
    ).toBe(true);
  });

  it('supports authorized rejection and cancellation with ticket synchronization', async () => {
    const order2 = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey: `kds-order-reject-${runId}`,
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(201);

    const rejected = await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchAId}/orders/${order2.body.order.id}/reject`,
      )
      .set('Authorization', `Bearer ${kitchenAToken}`)
      .send({ reason: 'Tandoor closed for maintenance' })
      .expect(200);

    expect(rejected.body.status).toBe(OrderStatus.REJECTED);
    expect(rejected.body.cancellation.reason).toBe(
      'Tandoor closed for maintenance',
    );

    const order3 = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey: `kds-order-cancel-${runId}`,
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: itemAId, quantity: 1 }],
      })
      .expect(201);

    const accepted3 = await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchAId}/orders/${order3.body.order.id}/accept`,
      )
      .set('Authorization', `Bearer ${kitchenAToken}`)
      .send({})
      .expect(200);

    const cancelled = await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchAId}/orders/${order3.body.order.id}/cancel`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ reason: 'Guest changed mind' })
      .expect(200);

    expect(cancelled.body.status).toBe(OrderStatus.CANCELLED);
    expect(cancelled.body.kitchenTickets[0].status).toBe(
      KitchenTicketStatus.CANCELLED,
    );
    expect(accepted3.body.kitchenTicket.id).toBe(
      cancelled.body.kitchenTickets[0].id,
    );
  });
});
