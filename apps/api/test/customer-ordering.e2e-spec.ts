import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/bootstrap/configure-app.js';
import { PasswordHasher } from '../src/common/security/password-hasher.service.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  OrderStatus,
  OrderType,
  TableSessionStatus,
  WaiterCallStatus,
} from '../src/generated/prisma/enums.js';

describe('Phase 6 Customer QR Ordering (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let ownerAToken: string;
  let restaurantAId: string;
  let restaurantBId: string;
  let branchAId: string;
  let tableAId: string;
  let qrTokenA: string;

  let itemId: string;
  let variantId: string;
  let addonId: string;
  let soldOutItemId: string;
  let otherRestaurantItemId: string;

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
      await prisma.notificationLog.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.waiterCall.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.kitchenTicket.deleteMany({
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

  it('sets up restaurant menu, table QR, and second restaurant isolation target', async () => {
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'QR Customer Owner A',
        email: `p6-owner-a-${runId}@example.com`,
        password: 'OwnerAPassword#123',
        restaurantName: `QR Diner ${runId}`,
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
        name: 'QR Customer Owner B',
        email: `p6-owner-b-${runId}@example.com`,
        password: 'OwnerBPassword#123',
        restaurantName: `QR Other ${runId}`,
      })
      .expect(201);

    restaurantBId = regB.body.restaurant.id;
    const ownerBToken = regB.body.tokens.accessToken;
    createdUserIds.push(regB.body.user.id);
    createdRestaurantIds.push(restaurantBId);

    const catA = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Bowls' })
      .expect(201);

    const itemRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId: catA.body.id,
        name: 'Paneer Tikka Bowl',
        basePrice: 250,
        isPublished: true,
        variants: [{ name: 'Large', price: 320, isDefault: false }],
        addons: [{ name: 'Extra Paneer', price: 60, maxQuantity: 3 }],
      })
      .expect(201);

    itemId = itemRes.body.id;
    variantId = itemRes.body.variants[0].id;
    addonId = itemRes.body.addons[0].id;

    const soldOutRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId: catA.body.id,
        name: 'Sold Out Item',
        basePrice: 150,
        isPublished: true,
      })
      .expect(201);
    soldOutItemId = soldOutRes.body.id;

    await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchAId}/menu/items/${soldOutItemId}/availability`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ isSoldOut: true })
      .expect(200);

    const catB = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantBId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ name: 'Other Bowls' })
      .expect(201);

    const itemB = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantBId}/menu/items`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({
        categoryId: catB.body.id,
        name: 'Other Restro Dish',
        basePrice: 100,
        isPublished: true,
      })
      .expect(201);
    otherRestaurantItemId = itemB.body.id;

    const tableRes = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'T-05', capacity: 4 })
      .expect(201);
    tableAId = tableRes.body.id;
    qrTokenA = tableRes.body.activeQr.token;
  });

  it('calculates totals server-side, blocks tampered fields/sold-out/cross-tenant items, handles idempotency, and preserves price snapshots', async () => {
    // Rejects arbitrary restaurantId / price injection via forbidNonWhitelisted
    await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey: `idem-tamper-${runId}`,
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        restaurantId: restaurantBId,
        items: [{ menuItemId: itemId, quantity: 1 }],
      })
      .expect(400);

    // Rejects ordering a sold-out item
    await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey: `idem-soldout-${runId}`,
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: soldOutItemId, quantity: 1 }],
      })
      .expect(409);

    // Rejects ordering an item belonging to Restaurant B using Restaurant A's QR token
    await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey: `idem-cross-${runId}`,
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: otherRestaurantItemId, quantity: 1 }],
      })
      .expect(404);

    // Valid order: 2 * (320 variant + 1 * 60 addon) = 2 * 380 = 760.00
    const idempotencyKey = `idem-valid-${runId}`;
    const placed = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey,
        customerName: 'Aarav',
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        specialInstructions: 'Ring bell on arrival',
        items: [
          {
            menuItemId: itemId,
            variantId,
            quantity: 2,
            specialInstructions: 'Less spicy',
            addons: [{ addonId, quantity: 1 }],
          },
        ],
      })
      .expect(201);

    expect(placed.body.isDuplicate).toBe(false);
    expect(placed.body.order.status).toBe(OrderStatus.PLACED);
    expect(placed.body.order.restaurantId).toBe(restaurantAId);
    expect(placed.body.order.branchId).toBe(branchAId);
    expect(placed.body.order.tableId).toBe(tableAId);
    expect(placed.body.order.totalAmount).toBe('760.00');
    expect(placed.body.order.items[0].totalPrice).toBe('760.00');

    // Duplicate submission with same idempotencyKey returns existing order cleanly
    const duplicate = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey,
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: itemId, variantId, quantity: 2 }],
      })
      .expect(201);

    expect(duplicate.body.isDuplicate).toBe(true);
    expect(duplicate.body.order.id).toBe(placed.body.order.id);

    // Verify customer & WhatsApp consent persisted
    const consents = await prisma.customerConsent.findMany({
      where: { restaurantId: restaurantAId },
    });
    expect(consents.some((c) => c.isGranted && c.purpose === 'ORDER_UPDATES')).toBe(
      true,
    );

    // Updating menu price does NOT alter the historical order snapshot
    await request(app.getHttpServer())
      .patch(
        `/api/v1/restaurants/${restaurantAId}/menu/items/${itemId}/variants/${variantId}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ price: 450 })
      .expect(200);

    const tracked = await request(app.getHttpServer())
      .get(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .expect(200);

    expect(tracked.body.orders).toHaveLength(1);
    expect(tracked.body.orders[0].totalAmount).toBe('760.00');
  });

  it('supports one-tap waiter calls and bill requests on the QR table session', async () => {
    const waiterRes = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/waiter-call`)
      .send({ reason: 'Need water and tissues' })
      .expect(201);

    expect(waiterRes.body.status).toBe(WaiterCallStatus.OPEN);
    expect(waiterRes.body.tableId).toBe(tableAId);

    const billRes = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/bill-request`)
      .send({ notes: 'Paying via UPI' })
      .expect(200);

    expect(billRes.body.status).toBe(TableSessionStatus.BILL_REQUESTED);
  });

  it('enforces dine-in geofence and delivery range when branch location is configured', async () => {
    // Configure branch geofence around Kolkata Park Street
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        latitude: 22.5535,
        longitude: 88.3521,
        dineInMaxDistanceMeters: 150,
        deliveryMaxDistanceKm: 4.0,
        allowDeliveryOrders: true,
      })
      .expect(200);

    const resolved = await request(app.getHttpServer())
      .get(`/api/v1/qr/resolve/${qrTokenA}`)
      .expect(200);
    expect(resolved.body.branch.latitude).toBeCloseTo(22.5535, 4);
    expect(resolved.body.branch.dineInMaxDistanceMeters).toBe(150);
    expect(resolved.body.branch.deliveryMaxDistanceKm).toBe(4);
    expect(resolved.body.branch.allowDeliveryOrders).toBe(true);

    // 1. Missing customer location fails when branch coordinates are configured
    await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey: `idem-noloc-${runId}`,
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        orderType: OrderType.DINE_IN,
        items: [{ menuItemId: itemId, variantId, quantity: 1 }],
      })
      .expect(400);

    // 2. Outside dine-in fence (~1.1 km north) rejects DINE_IN
    await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey: `idem-outsidedine-${runId}`,
        whatsappNumber: '+919876543210',
        whatsappOrderUpdatesConsent: true,
        orderType: OrderType.DINE_IN,
        customerLatitude: 22.5635,
        customerLongitude: 88.3521,
        items: [{ menuItemId: itemId, variantId, quantity: 1 }],
      })
      .expect(400);

    // 3. Same outside-dine-in customer CAN place a DELIVERY order with address
    const deliveryOrder = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey: `idem-delivery-${runId}`,
        customerName: 'Priya',
        whatsappNumber: '+919876543211',
        whatsappOrderUpdatesConsent: true,
        orderType: OrderType.DELIVERY,
        deliveryAddress: '18 Camac Street, Flat 3A, Kolkata 700017',
        customerLatitude: 22.5635,
        customerLongitude: 88.3521,
        items: [{ menuItemId: itemId, variantId, quantity: 1 }],
      })
      .expect(201);

    expect(deliveryOrder.body.order.orderType).toBe(OrderType.DELIVERY);
    expect(deliveryOrder.body.order.tableId).toBeNull();
    expect(deliveryOrder.body.order.tableSessionId).toBeNull();
    expect(deliveryOrder.body.trackingToken).toBeTruthy();
    expect(deliveryOrder.body.order.deliveryAddress).toBe(
      '18 Camac Street, Flat 3A, Kolkata 700017',
    );
    expect(deliveryOrder.body.order.distanceMeters).toBeGreaterThan(900);
    expect(deliveryOrder.body.order.distanceMeters).toBeLessThan(1300);

    // 4. Beyond 4.0 km (~11 km away) rejects DELIVERY as well
    await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA}/orders`)
      .send({
        idempotencyKey: `idem-toofar-${runId}`,
        whatsappNumber: '+919876543211',
        whatsappOrderUpdatesConsent: true,
        orderType: OrderType.DELIVERY,
        deliveryAddress: 'Salt Lake Sector V, Kolkata',
        customerLatitude: 22.5726,
        customerLongitude: 88.4339,
        items: [{ menuItemId: itemId, variantId, quantity: 1 }],
      })
      .expect(400);
  });

  it('supports standalone Google Maps delivery links without tables, private order tracking, and standalone delivery billing', async () => {
    const branchRes = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);

    const deliveryToken = branchRes.body.deliveryToken as string;
    expect(deliveryToken).toMatch(/^dlv_/);

    // Public resolve works without table metadata
    const resolved = await request(app.getHttpServer())
      .get(`/api/v1/delivery/resolve/${deliveryToken}`)
      .expect(200);
    expect(resolved.body.branch.id).toBe(branchAId);
    expect(resolved.body.table).toBeUndefined();

    // Place standalone delivery order inside 4 km radius
    const placed = await request(app.getHttpServer())
      .post(`/api/v1/delivery/resolve/${deliveryToken}/orders`)
      .send({
        idempotencyKey: `idem-gmap-${runId}`,
        customerName: 'Rohan',
        whatsappNumber: '+919876543299',
        whatsappOrderUpdatesConsent: true,
        deliveryAddress: '12 Theatre Road, Kolkata 700071',
        customerLatitude: 22.556,
        customerLongitude: 88.353,
        items: [{ menuItemId: itemId, variantId, quantity: 1 }],
      })
      .expect(201);

    const trackingToken = placed.body.trackingToken as string;
    const standaloneOrderId = placed.body.order.id as string;
    expect(trackingToken).toMatch(/^trk_/);
    expect(placed.body.order.orderType).toBe(OrderType.DELIVERY);
    expect(placed.body.order.tableId).toBeNull();
    expect(placed.body.order.tableSessionId).toBeNull();

    // Caller without matching trackingToken sees 0 orders (privacy protection)
    const anonymousList = await request(app.getHttpServer())
      .get(`/api/v1/delivery/resolve/${deliveryToken}/orders`)
      .expect(200);
    expect(anonymousList.body.orders).toHaveLength(0);

    // Caller with trackingToken sees only their delivery order
    const ownList = await request(app.getHttpServer())
      .get(
        `/api/v1/delivery/resolve/${deliveryToken}/orders?trackingTokens=${encodeURIComponent(trackingToken)}`,
      )
      .expect(200);
    expect(ownList.body.orders).toHaveLength(1);
    expect(ownList.body.orders[0].id).toBe(standaloneOrderId);

    // Staff can accept & progress standalone delivery order through KDS without a table
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/orders/${standaloneOrderId}/accept`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({})
      .expect(200);

    // Generate GST invoice & payment for standalone delivery order using trackingToken
    const invRes = await request(app.getHttpServer())
      .get(
        `/api/v1/delivery/resolve/${deliveryToken}/orders/${standaloneOrderId}/invoice?trackingToken=${encodeURIComponent(trackingToken)}`,
      )
      .expect(200);
    expect(invRes.body.invoice.orderId).toBe(standaloneOrderId);
    expect(invRes.body.invoice.tableSessionId).toBeNull();
    expect(invRes.body.invoice.tableNumber).toBe('DELIVERY');

    // Wrong trackingToken cannot read another customer's delivery invoice
    await request(app.getHttpServer())
      .get(
        `/api/v1/delivery/resolve/${deliveryToken}/orders/${standaloneOrderId}/invoice?trackingToken=trk_wrong`,
      )
      .expect(404);

    // Branch delivery link regeneration rotates token cleanly
    const regen = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/delivery-link/regenerate`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(201);
    expect(regen.body.deliveryToken).not.toBe(deliveryToken);
  });
});
