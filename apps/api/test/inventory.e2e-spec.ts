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
  InventoryUnit,
  NotificationEventType,
  StockMovementType,
  StockReversalPolicy,
} from '../src/generated/prisma/enums.js';

describe('Phase 11 Inventory Management (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let ownerAToken: string;
  let invManagerToken: string;
  let waiterToken: string;
  let ownerBToken: string;

  let restaurantAId: string;
  let branchA1Id: string;
  let branchA2Id: string;
  let restaurantBId: string;

  let biryaniItemId: string;
  let qrToken1: string;
  let qrToken2: string;
  let qrToken3: string;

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

    const password = 'InventoryPassword#123';

    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Inv Owner A',
        email: `inv-owner-a-${runId}@example.com`,
        password,
        restaurantName: `Biryani House ${runId}`,
      })
      .expect(201);
    ownerAToken = regA.body.tokens.accessToken;
    restaurantAId = regA.body.restaurant.id;
    branchA1Id = regA.body.branch.id;
    createdUserIds.push(regA.body.user.id);
    createdRestaurantIds.push(restaurantAId);

    // Enable staff WhatsApp low-stock alert phone
    await request(app.getHttpServer())
      .put(`/api/v1/branches/${branchA1Id}/notifications/preferences`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        whatsappEnabled: true,
        staffAlertWhatsappNumber: '+919911223344',
      })
      .expect(200);

    // Second branch in Restaurant A (for branch-specific stock isolation)
    const branch2 = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Howrah Branch',
        code: `HOW-${runId}`,
      })
      .expect(201);
    branchA2Id = branch2.body.id;

    // Register Inventory Manager + Waiter on Branch A1
    const invEmail = `inv-mgr-${runId}@example.com`;
    const regInv = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Inventory Manager', email: invEmail, password })
      .expect(201);
    invManagerToken = regInv.body.tokens.accessToken;
    createdUserIds.push(regInv.body.user.id);

    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: invEmail,
        branchAssignments: [
          { branchId: branchA1Id, role: BranchRole.INVENTORY_MANAGER },
        ],
      })
      .expect(201);

    const waiterEmail = `inv-waiter-${runId}@example.com`;
    const regWaiter = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Waiter Sam', email: waiterEmail, password })
      .expect(201);
    waiterToken = regWaiter.body.tokens.accessToken;
    createdUserIds.push(regWaiter.body.user.id);

    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: waiterEmail,
        branchAssignments: [{ branchId: branchA1Id, role: BranchRole.WAITER }],
      })
      .expect(201);

    // Restaurant B for cross-tenant checks
    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Inv Owner B',
        email: `inv-owner-b-${runId}@example.com`,
        password,
        restaurantName: `Other Kitchen ${runId}`,
      })
      .expect(201);
    ownerBToken = regB.body.tokens.accessToken;
    restaurantBId = regB.body.restaurant.id;
    createdUserIds.push(regB.body.user.id);
    createdRestaurantIds.push(restaurantBId);

    // Menu category + Chicken Biryani item
    const cat = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Biryani Specials' })
      .expect(201);

    const itemRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId: cat.body.id,
        name: 'Chicken Biryani',
        basePrice: 320,
        isPublished: true,
      })
      .expect(201);
    biryaniItemId = itemRes.body.id;

    // 3 tables so concurrent orders stay cleanly isolated
    const t1 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'I-01', capacity: 4 })
      .expect(201);
    qrToken1 = t1.body.activeQr.token;

    const t2 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'I-02', capacity: 4 })
      .expect(201);
    qrToken2 = t2.body.activeQr.token;

    const t3 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'I-03', capacity: 4 })
      .expect(201);
    qrToken3 = t3.body.activeQr.token;
  });

  afterAll(async () => {
    if (createdRestaurantIds.length > 0) {
      await prisma.notificationLog.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.stockMovement.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.purchaseOrder.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.recipe.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.branchInventoryStock.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.inventoryItem.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.inventoryCategory.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.supplier.deleteMany({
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
    await app?.close();
  });

  it('manages categories, ingredients, suppliers, recipes, purchase receipts, concurrency-safe deductions, auto sold-out, low-stock alerts, and reversals', async () => {
    // Waiter cannot read or mutate inventory (RBAC); Tenant B is blocked (403);
    // Inventory Manager on Branch A1 cannot access unassigned Branch A2 or tenant-wide mutations
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/inventory/stock`)
      .set('Authorization', `Bearer ${waiterToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/inventory/stock`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/inventory/stock`)
      .set('Authorization', `Bearer ${invManagerToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/inventory/categories`)
      .set('Authorization', `Bearer ${invManagerToken}`)
      .send({ name: 'ShouldFailBranchOnly' })
      .expect(403);

    // 1. Owner creates categories, ingredients (Chicken in KG, Rice in KG, Oil in L), and Supplier
    const catProteins = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/inventory/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Proteins' })
      .expect(201);

    const chicken = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/inventory/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Chicken',
        categoryId: catProteins.body.id,
        sku: 'CHK-01',
        unit: InventoryUnit.KILOGRAM,
        defaultReorderLevel: 0.5,
      })
      .expect(201);

    const rice = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/inventory/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Basmati Rice',
        unit: InventoryUnit.KILOGRAM,
        defaultReorderLevel: 0.5,
      })
      .expect(201);

    const oil = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/inventory/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Cooking Oil',
        unit: InventoryUnit.LITER,
        defaultReorderLevel: 0.2,
      })
      .expect(201);

    const supplier = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/inventory/suppliers`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Fresh Farm Foods',
        phone: '+919800112233',
      })
      .expect(201);

    // 2. Owner maps Chicken Biryani recipe (200g Chicken, 150g Rice, 20ml Oil)
    await request(app.getHttpServer())
      .put(`/api/v1/restaurants/${restaurantAId}/inventory/recipes`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        menuItemId: biryaniItemId,
        ingredients: [
          {
            inventoryItemId: chicken.body.id,
            quantityRequired: 200,
            unit: InventoryUnit.GRAM,
          },
          {
            inventoryItemId: rice.body.id,
            quantityRequired: 150,
            unit: InventoryUnit.GRAM,
          },
          {
            inventoryItemId: oil.body.id,
            quantityRequired: 20,
            unit: InventoryUnit.MILLILITER,
          },
        ],
      })
      .expect(200);

    // 3. Receive Purchase Order into Branch A1 (1.000 kg Chicken, 2.000 kg Rice, 1.000 L Oil)
    const poRes = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/inventory/purchases`)
      .set('Authorization', `Bearer ${invManagerToken}`)
      .send({
        idempotencyKey: `po-init-${runId}`,
        supplierId: supplier.body.id,
        invoiceNumber: 'FF-2026-01',
        receiveImmediately: true,
        items: [
          { inventoryItemId: chicken.body.id, quantity: 1, unitCost: 260 },
          { inventoryItemId: rice.body.id, quantity: 2, unitCost: 110 },
          { inventoryItemId: oil.body.id, quantity: 1, unitCost: 160 },
        ],
      })
      .expect(201);
    expect(poRes.body.totalCost).toBe('640');

    // Verify branch A2 remains isolated at 0 stock while branch A1 has 1.000 kg Chicken
    const stockA2 = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/inventory/stock`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    const chickenA2 = stockA2.body.find(
      (s: { inventoryItemId: string }) => s.inventoryItemId === chicken.body.id,
    );
    expect(chickenA2.currentQuantity).toBe('0.000');

    // 4. Place 3 customer orders of 2x Chicken Biryani each (= 0.400 kg Chicken per order).
    // Only 1.000 kg is available -> concurrent acceptance MUST let exactly 2 succeed and block the 3rd!
    const o1 = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken1}/orders`)
      .send({
        idempotencyKey: `conc-1-${runId}`,
        whatsappNumber: '+919876543001',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: biryaniItemId, quantity: 2 }],
      })
      .expect(201);
    const o2 = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken2}/orders`)
      .send({
        idempotencyKey: `conc-2-${runId}`,
        whatsappNumber: '+919876543002',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: biryaniItemId, quantity: 2 }],
      })
      .expect(201);
    const o3 = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken3}/orders`)
      .send({
        idempotencyKey: `conc-3-${runId}`,
        whatsappNumber: '+919876543003',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: biryaniItemId, quantity: 2 }],
      })
      .expect(201);

    const acceptResponses = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/branches/${branchA1Id}/orders/${o1.body.order.id}/accept`)
        .set('Authorization', `Bearer ${ownerAToken}`)
        .send({}),
      request(app.getHttpServer())
        .post(`/api/v1/branches/${branchA1Id}/orders/${o2.body.order.id}/accept`)
        .set('Authorization', `Bearer ${ownerAToken}`)
        .send({}),
      request(app.getHttpServer())
        .post(`/api/v1/branches/${branchA1Id}/orders/${o3.body.order.id}/accept`)
        .set('Authorization', `Bearer ${ownerAToken}`)
        .send({}),
    ]);

    const acceptedIds = [o1.body.order.id, o2.body.order.id, o3.body.order.id]
      .filter((_, idx) => acceptResponses[idx].status === 200);
    const blockedCount = acceptResponses.filter((r) => r.status === 409).length;
    expect(acceptedIds).toHaveLength(2);
    expect(blockedCount).toBe(1);

    // Remaining Chicken stock = 1.000 - 0.800 = 0.200 kg (<= 0.500 kg reorder level -> low-stock triggered!)
    const lowStockRes = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/inventory/low-stock`)
      .set('Authorization', `Bearer ${invManagerToken}`)
      .expect(200);
    expect(lowStockRes.body).toHaveLength(1);
    expect(lowStockRes.body[0].inventoryItemId).toBe(chicken.body.id);
    expect(lowStockRes.body[0].currentQuantity).toBe('0.200');
    expect(lowStockRes.body[0].lowStockAlertActive).toBe(true);

    // Check low-stock WhatsApp alert row was queued/logged
    const lowAlertLogs = await prisma.notificationLog.findMany({
      where: {
        restaurantId: restaurantAId,
        eventType: NotificationEventType.LOW_STOCK_ALERT,
      },
    });
    expect(lowAlertLogs.length).toBeGreaterThanOrEqual(1);

    // 5. Consume the final 0.200 kg Chicken via wastage adjustment -> 0.000 kg -> auto marks Chicken Biryani SOLD OUT!
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/inventory/adjustments`)
      .set('Authorization', `Bearer ${invManagerToken}`)
      .send({
        inventoryItemId: chicken.body.id,
        movementType: StockMovementType.WASTAGE,
        quantity: 0.2,
        reason: 'Trim loss during prep',
      })
      .expect(201);

    const publicMenuHidden = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/menu/public`)
      .expect(200);
    expect(
      publicMenuHidden.body.items.some(
        (i: { id: string }) => i.id === biryaniItemId,
      ),
    ).toBe(false);

    const publicMenuSoldOut = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/menu/public?includeSoldOut=true`)
      .expect(200);
    const biryaniPublic1 = publicMenuSoldOut.body.items.find(
      (i: { id: string }) => i.id === biryaniItemId,
    );
    expect(biryaniPublic1.isSoldOut).toBe(true);

    // Customer cannot order an auto sold-out dish
    await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken1}/orders`)
      .send({
        idempotencyKey: `sold-out-try-${runId}`,
        whatsappNumber: '+919876543009',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: biryaniItemId, quantity: 1 }],
      })
      .expect(409);

    // Wastage pushing below zero without explicit override must fail 409 (never silent negative)
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/inventory/adjustments`)
      .set('Authorization', `Bearer ${invManagerToken}`)
      .send({
        inventoryItemId: chicken.body.id,
        movementType: StockMovementType.WASTAGE,
        quantity: 0.1,
        reason: 'Should fail without override',
      })
      .expect(409);

    // 6. Cancel one accepted order (ALWAYS_REVERSE default) -> restores 0.400 kg Chicken & auto-clears sold out!
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/orders/${acceptedIds[0]}/cancel`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ reason: 'Customer left before cooking' })
      .expect(200);

    const stockAfterCancel = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/inventory/stock`)
      .set('Authorization', `Bearer ${invManagerToken}`)
      .expect(200);
    const chickenRestored = stockAfterCancel.body.find(
      (s: { inventoryItemId: string }) => s.inventoryItemId === chicken.body.id,
    );
    expect(chickenRestored.currentQuantity).toBe('0.400');

    const publicMenuRestocked = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/menu/public`)
      .expect(200);
    const biryaniPublic2 = publicMenuRestocked.body.items.find(
      (i: { id: string }) => i.id === biryaniItemId,
    );
    expect(biryaniPublic2.isSoldOut).toBe(false);

    // 7. Test REVERSE_BEFORE_PREPARING_ONLY + manual reversal endpoint
    await request(app.getHttpServer())
      .put(`/api/v1/restaurants/${restaurantAId}/inventory/policy`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        cancelStockReversalPolicy:
          StockReversalPolicy.REVERSE_BEFORE_PREPARING_ONLY,
      })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/orders/${acceptedIds[1]}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'PREPARING' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/orders/${acceptedIds[1]}/cancel`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ reason: 'Cancelled during prep' })
      .expect(200);

    // Auto-reversal did not fire because status was PREPARING
    const stockBeforeManualRev = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/inventory/stock`)
      .set('Authorization', `Bearer ${invManagerToken}`)
      .expect(200);
    expect(
      stockBeforeManualRev.body.find(
        (s: { inventoryItemId: string }) =>
          s.inventoryItemId === chicken.body.id,
      ).currentQuantity,
    ).toBe('0.400');

    // Authorized manual stock reversal restores remaining 0.400 kg -> 0.800 kg (> 0.500 kg reorder, clears alert!)
    await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchA1Id}/inventory/orders/${acceptedIds[1]}/reverse-stock`,
      )
      .set('Authorization', `Bearer ${invManagerToken}`)
      .send({ reason: 'Unopened packed prep recovered' })
      .expect(201);

    const stockFinal = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/inventory/stock`)
      .set('Authorization', `Bearer ${invManagerToken}`)
      .expect(200);
    const chickenFinal = stockFinal.body.find(
      (s: { inventoryItemId: string }) => s.inventoryItemId === chicken.body.id,
    );
    expect(chickenFinal.currentQuantity).toBe('0.800');
    expect(chickenFinal.lowStockAlertActive).toBe(false);

    // Verify ledger movements include PURCHASE_RECEIPT, ORDER_DEDUCTION, WASTAGE, ORDER_REVERSAL
    const ledger = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/inventory/movements`)
      .set('Authorization', `Bearer ${invManagerToken}`)
      .expect(200);
    const movementTypes = new Set(
      ledger.body.items.map((m: { movementType: string }) => m.movementType),
    );
    expect(movementTypes.has(StockMovementType.PURCHASE_RECEIPT)).toBe(true);
    expect(movementTypes.has(StockMovementType.ORDER_DEDUCTION)).toBe(true);
    expect(movementTypes.has(StockMovementType.WASTAGE)).toBe(true);
    expect(movementTypes.has(StockMovementType.ORDER_REVERSAL)).toBe(true);
  });
});
