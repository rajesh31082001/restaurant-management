import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModule } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/bootstrap/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  BranchRole,
  GstType,
  InventoryUnit,
  NotificationEventType,
  PaymentMethod,
  PaymentProviderType,
} from '../src/generated/prisma/enums.js';
import { ReportsService } from '../src/modules/reports/reports.service.js';

function binaryParser(
  res: NodeJS.ReadableStream,
  callback: (err: Error | null, data?: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
  res.on('error', (err) => callback(err));
}

describe('Phase 12 Owner Dashboard, Analytics, Excel Export & 11 PM Reports (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let reportsService: ReportsService;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let ownerAToken: string;
  let branchManagerA1Token: string;
  let waiterA1Token: string;
  let ownerBToken: string;

  let restaurantAId: string;
  let branchA1Id: string;
  let branchA2Id: string;
  let restaurantBId: string;

  let mainCategoryId: string;
  let dessertCategoryId: string;
  let mainItemId: string;
  let dessertItemId: string;

  let qrTokenA1: string;
  let qrTokenA2: string;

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
    reportsService = app.get(ReportsService);

    const password = 'ReportsPassword#123';

    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Reports Owner A',
        email: `rep-owner-a-${runId}@example.com`,
        password,
        restaurantName: `Saffron Group ${runId}`,
      })
      .expect(201);
    ownerAToken = regA.body.tokens.accessToken;
    restaurantAId = regA.body.restaurant.id;
    branchA1Id = regA.body.branch.id;
    createdUserIds.push(regA.body.user.id);
    createdRestaurantIds.push(restaurantAId);

    // Legal/GST/Branch setup + 5% CGST/SGST tax rate
    await request(app.getHttpServer())
      .patch(`/api/v1/restaurants/${restaurantAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        legalName: 'Saffron Foods Pvt Ltd',
        gstin: '19AABCS9999K1Z2',
        settings: {
          upiVpa: 'saffron@okaxis',
          upiPayeeName: 'Saffron Foods',
        },
      })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/billing/tax-rates`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'GST 5%',
        ratePercent: 5,
        gstType: GstType.CGST_SGST,
        isDefault: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .put(`/api/v1/branches/${branchA1Id}/notifications/preferences`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        whatsappEnabled: true,
        ownerAlertWhatsappNumber: '+919876540000',
      })
      .expect(200);

    // Second branch A2 in Asia/Kolkata
    const b2Res = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Salt Lake Branch',
        code: `SL-${runId}`,
        timezone: 'Asia/Kolkata',
      })
      .expect(201);
    branchA2Id = b2Res.body.id;

    // Staff: Branch Manager on A1 only + Waiter on A1
    const mgrEmail = `rep-mgr-${runId}@example.com`;
    const regMgr = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Manager Anita', email: mgrEmail, password })
      .expect(201);
    branchManagerA1Token = regMgr.body.tokens.accessToken;
    createdUserIds.push(regMgr.body.user.id);
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: mgrEmail,
        branchAssignments: [
          { branchId: branchA1Id, role: BranchRole.BRANCH_MANAGER },
        ],
      })
      .expect(201);

    const waiterEmail = `rep-waiter-${runId}@example.com`;
    const regWaiter = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Waiter Rohan', email: waiterEmail, password })
      .expect(201);
    waiterA1Token = regWaiter.body.tokens.accessToken;
    createdUserIds.push(regWaiter.body.user.id);
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: waiterEmail,
        branchAssignments: [{ branchId: branchA1Id, role: BranchRole.WAITER }],
      })
      .expect(201);

    // Tenant B for isolation
    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Reports Owner B',
        email: `rep-owner-b-${runId}@example.com`,
        password,
        restaurantName: `Other Bistro ${runId}`,
      })
      .expect(201);
    ownerBToken = regB.body.tokens.accessToken;
    restaurantBId = regB.body.restaurant.id;
    createdUserIds.push(regB.body.user.id);
    createdRestaurantIds.push(restaurantBId);

    // Categories + Dishes
    const catMain = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Mains' })
      .expect(201);
    mainCategoryId = catMain.body.id;

    const catDessert = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Desserts' })
      .expect(201);
    dessertCategoryId = catDessert.body.id;

    const dish1 = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId: mainCategoryId,
        name: 'Mutton Biryani',
        basePrice: 500,
        isPublished: true,
      })
      .expect(201);
    mainItemId = dish1.body.id;

    const dish2 = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId: dessertCategoryId,
        name: 'Gulab Jamun',
        basePrice: 100,
        isPublished: true,
      })
      .expect(201);
    dessertItemId = dish2.body.id;

    // Inventory ingredient on Branch A1 (flagged low stock)
    const riceItem = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/inventory/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Saffron Rice',
        unit: InventoryUnit.KILOGRAM,
        defaultReorderLevel: 5,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/inventory/adjustments`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        inventoryItemId: riceItem.body.id,
        movementType: 'OPENING_STOCK',
        quantity: 2,
        reason: 'Opening test stock below reorder level',
      })
      .expect(201);

    // Tables
    const tA1 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'R-01', capacity: 4 })
      .expect(201);
    qrTokenA1 = tA1.body.activeQr.token;

    const tA2 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA2Id}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'R-02', capacity: 4 })
      .expect(201);
    qrTokenA2 = tA2.body.activeQr.token;
  });

  afterAll(async () => {
    if (createdRestaurantIds.length > 0) {
      await prisma.notificationLog.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.reportExportLog.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.dailySalesSummary.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.stockMovement.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.branchInventoryStock.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.inventoryItem.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.refund.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.payment.deleteMany({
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
      await prisma.taxRate.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.waiterCall.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.notificationLog.deleteMany({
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

  it('aggregates live multi-branch analytics, filters accurately, enforces RBAC/tenant isolation, exports multi-sheet XLSX, and triggers 11 PM daily report', async () => {
    // 1. Place and settle Order A1 on Branch A1: 2x Mutton Biryani (1000) + 1x Gulab Jamun (100) = 1100 + 5% GST (55) = 1155
    const ordA1 = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA1}/orders`)
      .send({
        idempotencyKey: `rep-a1-${runId}`,
        customerName: 'Aditi',
        whatsappNumber: '+919876500111',
        whatsappOrderUpdatesConsent: true,
        whatsappMarketingConsent: true,
        items: [
          { menuItemId: mainItemId, quantity: 2 },
          { menuItemId: dessertItemId, quantity: 1 },
        ],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/orders/${ordA1.body.order.id}/accept`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({})
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/orders/${ordA1.body.order.id}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'PREPARING' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/orders/${ordA1.body.order.id}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'READY' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/orders/${ordA1.body.order.id}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'SERVED' })
      .expect(200);

    const invA1 = await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchA1Id}/invoices/from-session/${ordA1.body.order.tableSessionId}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({})
      .expect(201);
    expect(invA1.body.totalAmount).toBe('1155.00');

    const payA1 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA1Id}/invoices/${invA1.body.id}/payments`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        idempotencyKey: `rep-pay-a1-${runId}`,
        method: PaymentMethod.CASH,
        provider: PaymentProviderType.MANUAL_CASH,
        amount: 1155,
      })
      .expect(201);

    // Partial refund of Rs 55 on Branch A1 -> Net collected on A1 becomes 1100.00
    await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchA1Id}/payments/${payA1.body.payment.id}/refunds`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        idempotencyKey: `rep-ref-a1-${runId}`,
        amount: 55,
        reason: 'Dessert discount refund',
      })
      .expect(201);

    // Cancelled order on Branch A1 (Rs 500) -> must NOT count toward valid sales/items
    const ordCancelled = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA1}/orders`)
      .send({
        idempotencyKey: `rep-cancel-${runId}`,
        whatsappNumber: '+919876500112',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: mainItemId, quantity: 1 }],
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchA1Id}/orders/${ordCancelled.body.order.id}/cancel`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ reason: 'Changed mind' })
      .expect(200);

    // Order on Branch A2: 1x Mutton Biryani (500), invoice 525.00, paid via UPI_QR (settled manually)
    const ordA2 = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrTokenA2}/orders`)
      .send({
        idempotencyKey: `rep-a2-${runId}`,
        whatsappNumber: '+919876500111',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId: mainItemId, quantity: 1 }],
      })
      .expect(201);

    const invA2 = await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchA2Id}/invoices/from-session/${ordA2.body.order.tableSessionId}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({})
      .expect(201);

    const payA2 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA2Id}/invoices/${invA2.body.id}/payments`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        idempotencyKey: `rep-pay-a2-${runId}`,
        method: PaymentMethod.UPI_QR,
        provider: PaymentProviderType.UPI_DEEP_LINK,
        amount: 525,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchA2Id}/payments/${payA2.body.payment.id}/confirm-manual`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ referenceNumber: 'UTR-REP-525' })
      .expect(200);

    // 2. RBAC & Multi-tenant / Cross-Branch Security Checks
    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/reports/dashboard`)
      .set('Authorization', `Bearer ${waiterA1Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/reports/dashboard`)
      .set('Authorization', `Bearer ${waiterA1Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/reports/export/xlsx`)
      .set('Authorization', `Bearer ${waiterA1Token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/reports/dashboard`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(403);

    // Branch Manager A1 can access Branch A1 reports, NOT unassigned Branch A2 or Tenant-wide
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/reports/dashboard`)
      .set('Authorization', `Bearer ${branchManagerA1Token}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/reports/dashboard`)
      .set('Authorization', `Bearer ${branchManagerA1Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/reports/dashboard`)
      .set('Authorization', `Bearer ${branchManagerA1Token}`)
      .expect(403);

    // 3. Owner centralized multi-branch dashboard verification
    const dash = await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/reports/dashboard`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);

    // Valid orders = 2 (A1 + A2); cancelled = 1; gross order sales = 1100 + 500 = 1600.00
    expect(dash.body.today.totalOrders).toBe(2);
    expect(dash.body.today.salesAmount).toBe('1600.00');
    // Net collected = 1155 (cash) + 525 (UPI_QR) - 55 (refund) = 1625.00
    expect(dash.body.today.netCollectedAmount).toBe('1625.00');
    expect(dash.body.summary.cancelledOrders).toBe(1);
    expect(dash.body.summary.refundTotal).toBe('55.00');
    expect(dash.body.summary.taxTotal).toBe('80.00'); // 55.00 + 25.00 GST
    expect(dash.body.branchPerformance).toHaveLength(2);
    expect(dash.body.inventoryOverview.lowStockCount).toBe(1);
    expect(dash.body.customerStats.repeatCustomersInPeriod).toBe(1); // +919876500111 ordered on A1 & A2
    expect(dash.body.customerStats.marketingOptedInCount).toBe(1);

    // Best seller = Mutton Biryani (qty 3: 2 on A1 + 1 on A2 = 1500.00)
    expect(dash.body.bestSellingItems[0].itemName).toBe('Mutton Biryani');
    expect(dash.body.bestSellingItems[0].quantitySold).toBe(3);
    expect(dash.body.bestSellingItems[0].revenue).toBe('1500.00');

    // Category filter check (Desserts only -> Gulab Jamun 100.00)
    const dessertReport = await request(app.getHttpServer())
      .get(
        `/api/v1/restaurants/${restaurantAId}/reports/sales?categoryId=${dessertCategoryId}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(dessertReport.body.summary.grossSales).toBe('100.00');
    expect(dessertReport.body.itemSales).toHaveLength(1);
    expect(dessertReport.body.itemSales[0].itemName).toBe('Gulab Jamun');

    // 4. Downloadable Multi-Sheet Excel (.xlsx) Export
    const xlsxRes = await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/reports/export/xlsx`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);

    expect(xlsxRes.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(xlsxRes.headers['content-disposition']).toContain('.xlsx');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      Uint8Array.from(xlsxRes.body as Buffer).buffer,
    );
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Sales Summary',
      'Orders',
      'Order Items',
      'Payments & GST',
      'Inventory Summary',
      'Customers',
    ]);
    expect(wb.getWorksheet('Payments & GST')?.rowCount).toBeGreaterThanOrEqual(3);
    expect(wb.getWorksheet('Inventory Summary')?.rowCount).toBeGreaterThanOrEqual(2);

    const exportLogs = await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/reports/exports`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(exportLogs.body).toHaveLength(1);
    expect(exportLogs.body[0].format).toBe('XLSX');

    // 5. Simulate 11:00 PM IST (17:30 UTC) scheduler tick -> persists summary & queues WhatsApp once
    const simulatedElevenPmIst = new Date('2026-12-18T17:30:00.000Z');
    const processedFirst =
      await reportsService.runElevenPmSchedulerTick(simulatedElevenPmIst);
    expect(processedFirst).toBeGreaterThanOrEqual(2);

    const summaries = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/reports/daily-summaries`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(200);
    expect(summaries.body.some((s: { summaryDate: string }) => s.summaryDate === '2026-12-18')).toBe(true);

    const dailyReportNotifs = await prisma.notificationLog.findMany({
      where: {
        restaurantId: restaurantAId,
        branchId: branchA1Id,
        eventType: NotificationEventType.DAILY_SALES_REPORT,
      },
    });
    expect(dailyReportNotifs).toHaveLength(1);

    // Re-running tick in the same 11 PM window must NOT duplicate report send for Branch A1
    await reportsService.runElevenPmSchedulerTick(simulatedElevenPmIst);
    const dailyReportNotifsAfter = await prisma.notificationLog.findMany({
      where: {
        restaurantId: restaurantAId,
        branchId: branchA1Id,
        eventType: NotificationEventType.DAILY_SALES_REPORT,
      },
    });
    expect(dailyReportNotifsAfter).toHaveLength(1);
  });
});
