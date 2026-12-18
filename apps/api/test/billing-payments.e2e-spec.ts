import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/bootstrap/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  BranchRole,
  GstType,
  InvoiceStatus,
  OrderStatus,
  PaymentMethod,
  PaymentProviderType,
  PaymentStatus,
  RefundStatus,
  TableSessionStatus,
} from '../src/generated/prisma/enums.js';
import { DevSandboxPaymentProvider } from '../src/modules/payments/providers/dev-sandbox.provider.js';
import { hmacSha256Hex } from '../src/modules/payments/providers/payment-provider.interface.js';

describe('Phase 9 Billing, GST & Payments (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let sandboxProvider: DevSandboxPaymentProvider;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let ownerAToken: string;
  let ownerBToken: string;
  let cashierAToken: string;

  let restaurantAId: string;
  let restaurantBId: string;
  let branchAId: string;
  let branchBId: string;

  let menuItemId: string;
  let table1Id: string;
  let qrToken1: string;
  let table2Id: string;
  let qrToken2: string;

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
    sandboxProvider = app.get(DevSandboxPaymentProvider);

    const password = 'BillingPassword#123';

    // Restaurant A
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Billing Owner A',
        email: `bill-owner-a-${runId}@example.com`,
        password,
        restaurantName: `Spice Bistro ${runId}`,
      })
      .expect(201);
    ownerAToken = regA.body.tokens.accessToken;
    restaurantAId = regA.body.restaurant.id;
    branchAId = regA.body.branch.id;
    createdUserIds.push(regA.body.user.id);
    createdRestaurantIds.push(restaurantAId);

    // Configure GSTIN, Legal Name, UPI VPA, and 5% CGST+SGST rate (never hardcoded)
    await request(app.getHttpServer())
      .patch(`/api/v1/restaurants/${restaurantAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        legalName: 'Spice Bistro Hospitality Pvt Ltd',
        gstin: '19AABCS1234F1Z5',
        settings: {
          upiVpa: 'spicebistro@okaxis',
          upiPayeeName: 'Spice Bistro',
          invoicePrefix: 'SB',
          defaultGstType: GstType.CGST_SGST,
        },
      })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchAId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        addressLine1: '42 Park Street',
        city: 'Kolkata',
        state: 'West Bengal',
        postalCode: '700016',
        phone: '+919876543210',
      })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/billing/tax-rates`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'GST 5% Restaurant Service',
        ratePercent: 5,
        gstType: GstType.CGST_SGST,
        hsnSacCode: '996331',
        isDefault: true,
      })
      .expect(201);

    // Register Cashier A on branchA
    const cashierEmail = `bill-cashier-${runId}@example.com`;
    const regCashier = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Cashier Priya', email: cashierEmail, password })
      .expect(201);
    cashierAToken = regCashier.body.tokens.accessToken;
    createdUserIds.push(regCashier.body.user.id);

    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/memberships`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        email: cashierEmail,
        branchAssignments: [{ branchId: branchAId, role: BranchRole.CASHIER }],
      })
      .expect(201);

    // Restaurant B (for cross-tenant checks)
    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Billing Owner B',
        email: `bill-owner-b-${runId}@example.com`,
        password,
        restaurantName: `Other Place ${runId}`,
      })
      .expect(201);
    ownerBToken = regB.body.tokens.accessToken;
    restaurantBId = regB.body.restaurant.id;
    branchBId = regB.body.branch.id;
    createdUserIds.push(regB.body.user.id);
    createdRestaurantIds.push(restaurantBId);

    // Menu Item (Rs 400 base)
    const cat = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Platters' })
      .expect(201);

    const itemRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId: cat.body.id,
        name: 'Royal Kebab Platter',
        basePrice: 400,
        isPublished: true,
      })
      .expect(201);
    menuItemId = itemRes.body.id;

    const t1 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'B-01', capacity: 4 })
      .expect(201);
    table1Id = t1.body.id;
    qrToken1 = t1.body.activeQr.token;

    const t2 = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/tables`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 'B-02', capacity: 4 })
      .expect(201);
    table2Id = t2.body.id;
    qrToken2 = t2.body.activeQr.token;
  });

  afterAll(async () => {
    if (createdRestaurantIds.length > 0) {
      await prisma.notificationLog.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.refund.deleteMany({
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
      await prisma.taxRate.deleteMany({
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

  it('issues Rule-46 GST invoice, renders PDF, generates free upi://pay QR, preserves snapshot after menu changes, and confirms UTR manually', async () => {
    // Customer places order for Rs 400 -> 5% GST (CGST 10 + SGST 10) = Rs 420.00
    const placed = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken1}/orders`)
      .send({
        idempotencyKey: `ord-upi-${runId}`,
        customerName: 'Rohan Das',
        whatsappNumber: '+919800001111',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId, quantity: 1 }],
      })
      .expect(201);
    const session1Id = placed.body.order.tableSessionId as string;

    // Customer fetches/issues GST invoice via QR endpoint
    const qrInvoiceRes = await request(app.getHttpServer())
      .get(`/api/v1/qr/resolve/${qrToken1}/invoice`)
      .expect(200);
    const inv = qrInvoiceRes.body.invoice;
    const invoice1Id = inv.id as string;

    expect(inv.invoiceNumber).toMatch(/^SB-/);
    expect(inv.sellerLegalName).toBe('Spice Bistro Hospitality Pvt Ltd');
    expect(inv.sellerGstin).toBe('19AABCS1234F1Z5');
    expect(inv.taxableAmount).toBe('400.00');
    expect(inv.cgstAmount).toBe('10.00');
    expect(inv.sgstAmount).toBe('10.00');
    expect(inv.igstAmount).toBe('0.00');
    expect(inv.totalAmount).toBe('420.00');
    expect(inv.balanceDue).toBe('420.00');

    // Menu price change does NOT mutate historical invoice snapshot
    await request(app.getHttpServer())
      .patch(`/api/v1/restaurants/${restaurantAId}/menu/items/${menuItemId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ basePrice: 999 })
      .expect(200);

    const invAfterMenuEdit = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/invoices/${invoice1Id}`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .expect(200);
    expect(invAfterMenuEdit.body.totalAmount).toBe('420.00');

    // Cross-tenant access blocked (Restaurant B cannot read or confirm Restaurant A invoice)
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/invoices/${invoice1Id}`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchBId}/invoices/${invoice1Id}`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(404);

    // Download GST Invoice PDF binary
    const pdfRes = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/invoices/${invoice1Id}/pdf`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfRes.body).toString('utf8', 0, 5)).toBe('%PDF-');

    // Customer generates free upi://pay?... QR code (never auto-marks invoice paid!)
    const upiPayRes = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken1}/payments`)
      .send({
        idempotencyKey: `cust-upi-${runId}`,
        method: PaymentMethod.UPI_QR,
        provider: PaymentProviderType.UPI_DEEP_LINK,
      })
      .expect(201);

    expect(upiPayRes.body.payment.status).toBe(PaymentStatus.PENDING);
    expect(upiPayRes.body.payment.upiUri).toContain('upi://pay?');
    expect(upiPayRes.body.payment.upiUri).toContain('pa=spicebistro%40okaxis');
    expect(upiPayRes.body.payment.upiUri).toContain('am=420.00');
    expect(upiPayRes.body.payment.upiQrDataUrl).toMatch(
      /^data:image\/png;base64,/,
    );
    expect(upiPayRes.body.invoice.status).toBe(InvoiceStatus.ISSUED);

    // Table close is blocked while invoice is unpaid
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/sessions/${session1Id}/close`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({})
      .expect(409);

    // Cashier verifies UPI bank/app credit with UTR reference
    const confirmed = await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchAId}/payments/${upiPayRes.body.payment.id}/confirm-manual`,
      )
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({ referenceNumber: `UTR99887766${runId}` })
      .expect(200);

    expect(confirmed.body.payment.status).toBe(PaymentStatus.CAPTURED);
    expect(confirmed.body.invoice.status).toBe(InvoiceStatus.PAID);
    expect(confirmed.body.invoice.balanceDue).toBe('0.00');
  });

  it('enforces HMAC webhook signatures, deduplicates replays, handles amount mismatch, supports split + cash + tip settlement, and issues auditable refunds', async () => {
    // Restore basePrice to 500 -> order qty 2 = 1000.00 + 5% GST = 1050.00
    await request(app.getHttpServer())
      .patch(`/api/v1/restaurants/${restaurantAId}/menu/items/${menuItemId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ basePrice: 500 })
      .expect(200);

    const orderRes = await request(app.getHttpServer())
      .post(`/api/v1/qr/resolve/${qrToken2}/orders`)
      .send({
        idempotencyKey: `ord-split-${runId}`,
        whatsappNumber: '+919811112222',
        whatsappOrderUpdatesConsent: true,
        items: [{ menuItemId, quantity: 2 }],
      })
      .expect(201);
    const orderId = orderRes.body.order.id as string;
    const session2Id = orderRes.body.order.tableSessionId as string;
    expect(table1Id).not.toBe(table2Id);

    // Advance order -> ACCEPTED -> PREPARING -> READY -> SERVED
    const accepted = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/orders/${orderId}/accept`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({})
      .expect(200);
    await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchAId}/kitchen/tickets/${accepted.body.kitchenTicket.id}/status`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'PREPARING' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchAId}/kitchen/tickets/${accepted.body.kitchenTicket.id}/status`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'READY' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchAId}/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: OrderStatus.SERVED })
      .expect(200);

    // Cashier generates GST invoice (1000.00 + 50.00 GST = 1050.00)
    const invRes = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/invoices/from-session/${session2Id}`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({})
      .expect(201);
    const invoice2Id = invRes.body.id as string;
    expect(invRes.body.totalAmount).toBe('1050.00');

    // Cannot void once we check void rules later — here test split online payment #1 (400.00)
    const p1Res = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/invoices/${invoice2Id}/payments`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({
        idempotencyKey: `split-gw-1-${runId}`,
        method: PaymentMethod.GATEWAY_LINK,
        provider: PaymentProviderType.DEV_SANDBOX,
        amount: 400,
      })
      .expect(201);
    const sbxOrder1 = p1Res.body.payment.providerOrderId as string;

    // Duplicate idempotencyKey returns original payment without double creation
    const p1Dup = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/invoices/${invoice2Id}/payments`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({
        idempotencyKey: `split-gw-1-${runId}`,
        method: PaymentMethod.GATEWAY_LINK,
        provider: PaymentProviderType.DEV_SANDBOX,
        amount: 400,
      })
      .expect(201);
    expect(p1Dup.body.isDuplicate).toBe(true);
    expect(p1Dup.body.payment.id).toBe(p1Res.body.payment.id);

    const secret = sandboxProvider.getWebhookSecret();

    // Tampered webhook signature rejected (401)
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/payments/dev_sandbox')
      .set('x-sandbox-signature', 'deadbeef'.repeat(8))
      .send({
        eventId: `evt-bad-${runId}`,
        providerOrderId: sbxOrder1,
        providerPaymentId: `sbx_pay_bad_${runId}`,
        status: 'CAPTURED',
        amount: '400.00',
        currency: 'INR',
      })
      .expect(401);

    // Signed webhook with WRONG amount (10.00 instead of 400.00) -> fails payment instead of marking paid
    const mismatchPayload = JSON.stringify({
      eventId: `evt-mismatch-${runId}`,
      providerOrderId: sbxOrder1,
      providerPaymentId: `sbx_pay_m_${runId}`,
      status: 'CAPTURED',
      amount: '10.00',
      currency: 'INR',
    });
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/payments/dev_sandbox')
      .set('Content-Type', 'application/json')
      .set('x-sandbox-signature', hmacSha256Hex(secret, mismatchPayload))
      .send(mismatchPayload)
      .expect(200);

    const afterMismatch = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/invoices/${invoice2Id}`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .expect(200);
    expect(afterMismatch.body.status).toBe(InvoiceStatus.ISSUED);
    expect(afterMismatch.body.paidAmount).toBe('0.00');

    // Create second online split payment (400.00) and send valid HMAC webhook -> CAPTURED + PARTIALLY_PAID
    const p2Res = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/invoices/${invoice2Id}/payments`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({
        idempotencyKey: `split-gw-2-${runId}`,
        method: PaymentMethod.GATEWAY_LINK,
        provider: PaymentProviderType.DEV_SANDBOX,
        amount: 400,
      })
      .expect(201);
    const sbxOrder2 = p2Res.body.payment.providerOrderId as string;

    const validPayload = JSON.stringify({
      eventId: `evt-ok-${runId}`,
      providerOrderId: sbxOrder2,
      providerPaymentId: `sbx_pay_ok_${runId}`,
      status: 'CAPTURED',
      amount: '400.00',
      currency: 'INR',
    });
    const sigOk = hmacSha256Hex(secret, validPayload);

    const whOk = await request(app.getHttpServer())
      .post('/api/v1/webhooks/payments/dev_sandbox')
      .set('Content-Type', 'application/json')
      .set('x-sandbox-signature', sigOk)
      .send(validPayload)
      .expect(200);
    expect(whOk.body.status).toBe('captured');

    // Duplicate webhook replay ignored safely
    const whDup = await request(app.getHttpServer())
      .post('/api/v1/webhooks/payments/dev_sandbox')
      .set('Content-Type', 'application/json')
      .set('x-sandbox-signature', sigOk)
      .send(validPayload)
      .expect(200);
    expect(whDup.body.status).toBe('duplicate_ignored');

    const partialInv = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchAId}/invoices/${invoice2Id}`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .expect(200);
    expect(partialInv.body.status).toBe(InvoiceStatus.PARTIALLY_PAID);
    expect(partialInv.body.paidAmount).toBe('400.00');
    expect(partialInv.body.balanceDue).toBe('650.00');

    // Cannot void an invoice with captured payments
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/invoices/${invoice2Id}/void`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({ reason: 'Should not void paid balance' })
      .expect(409);

    // Final split payment: remaining 650.00 Cash + 50.00 Tip -> PAID + SERVED order auto-COMPLETED -> table closes!
    const cashPay = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/invoices/${invoice2Id}/payments`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({
        idempotencyKey: `split-cash-${runId}`,
        method: PaymentMethod.CASH,
        amount: 650,
        tipAmount: 50,
        confirmImmediately: true,
      })
      .expect(201);

    expect(cashPay.body.invoice.status).toBe(InvoiceStatus.PAID);
    expect(cashPay.body.invoice.tipAmount).toBe('50.00');
    expect(cashPay.body.invoice.totalAmount).toBe('1100.00');
    expect(cashPay.body.invoice.paidAmount).toBe('1100.00');
    expect(cashPay.body.invoice.balanceDue).toBe('0.00');

    const closedTable = await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchAId}/sessions/${session2Id}/close`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({ notes: 'Paid via split gateway + cash' })
      .expect(200);
    expect(closedTable.body.status).toBe(TableSessionStatus.CLOSED);

    // Auditable partial refund on online payment p2 (100.00 refunded out of 400.00)
    const refundRes = await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchAId}/payments/${p2Res.body.payment.id}/refunds`,
      )
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({
        idempotencyKey: `ref-${runId}`,
        amount: 100,
        reason: 'Damaged side item compensation',
      })
      .expect(201);

    expect(refundRes.body.refund.status).toBe(RefundStatus.PROCESSED);
    expect(refundRes.body.refund.amount).toBe('100.00');
    expect(refundRes.body.payment.status).toBe(PaymentStatus.PARTIALLY_REFUNDED);
    expect(refundRes.body.invoice.refundedAmount).toBe('100.00');

    // Duplicate refund idempotency key does NOT refund twice
    const refundDup = await request(app.getHttpServer())
      .post(
        `/api/v1/branches/${branchAId}/payments/${p2Res.body.payment.id}/refunds`,
      )
      .set('Authorization', `Bearer ${cashierAToken}`)
      .send({
        idempotencyKey: `ref-${runId}`,
        amount: 100,
        reason: 'Retry check',
      })
      .expect(201);
    expect(refundDup.body.isDuplicate).toBe(true);
  });
});
