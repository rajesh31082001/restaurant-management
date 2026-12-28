import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InvoiceStatus,
  OrderStatus,
  PaymentMethod,
  PaymentProviderType,
  PaymentStatus,
  Prisma,
  RefundStatus,
} from '../../generated/prisma/client.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { PrismaService } from '../../database/prisma.service.js';
import { KitchenGateway } from '../../gateways/kitchen.gateway.js';
import { AuditService } from '../audit/audit.service.js';
import { INVOICE_FULL_SELECT, serializeInvoice } from '../billing/billing.mapper.js';
import { BillingService } from '../billing/billing.service.js';
import { formatMoney } from '../menu/menu.mapper.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ORDER_FULL_SELECT, serializeOrder } from '../orders/orders.mapper.js';
import { TablesService } from '../tables/tables.service.js';
import type {
  ConfirmManualPaymentDto,
  CreatePaymentDto,
  CreateRefundDto,
  CustomerCreatePaymentDto,
} from './dto/payments.dto.js';
import { CashfreePaymentProvider } from './providers/cashfree.provider.js';
import { DevSandboxPaymentProvider } from './providers/dev-sandbox.provider.js';
import type { OnlinePaymentProvider } from './providers/payment-provider.interface.js';
import { RazorpayPaymentProvider } from './providers/razorpay.provider.js';
import { UpiDeepLinkProvider } from './providers/upi-deep-link.provider.js';

const PAYMENT_SELECT = {
  id: true,
  restaurantId: true,
  branchId: true,
  invoiceId: true,
  initiatedByUserId: true,
  idempotencyKey: true,
  provider: true,
  method: true,
  status: true,
  amount: true,
  tipAmount: true,
  currency: true,
  providerOrderId: true,
  providerPaymentId: true,
  paymentLinkUrl: true,
  upiUri: true,
  upiQrDataUrl: true,
  referenceNumber: true,
  failureReason: true,
  paidAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PaymentSelect;

type SelectedPayment = Prisma.PaymentGetPayload<{
  select: typeof PAYMENT_SELECT;
}>;

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly auditService: AuditService,
    private readonly billingService: BillingService,
    private readonly tablesService: TablesService,
    private readonly upiDeepLinkProvider: UpiDeepLinkProvider,
    private readonly devSandboxProvider: DevSandboxPaymentProvider,
    private readonly razorpayProvider: RazorpayPaymentProvider,
    private readonly cashfreeProvider: CashfreePaymentProvider,
    @Optional() private readonly kitchenGateway?: KitchenGateway,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  // --------------------------------
  // STAFF PAYMENTS & REFUNDS
  // --------------------------------

  async createStaffPayment(
    tenant: TenantContext,
    invoiceId: string,
    actorUserId: string,
    dto: CreatePaymentDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    return this.initiatePayment({
      restaurantId: tenant.restaurantId,
      branchId,
      invoiceId,
      actorUserId,
      idempotencyKey: dto.idempotencyKey,
      method: dto.method,
      provider: dto.provider,
      amount: dto.amount,
      tipAmount: dto.tipAmount,
      confirmImmediately: dto.confirmImmediately ?? true,
      referenceNumber: dto.referenceNumber,
      ipAddress,
    });
  }

  async confirmManualPayment(
    tenant: TenantContext,
    paymentId: string,
    actorUserId: string,
    dto: ConfirmManualPaymentDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { id: paymentId, branchId, restaurantId: tenant.restaurantId },
        select: PAYMENT_SELECT,
      });

      if (!payment) {
        throw new NotFoundException('Payment not found in this branch');
      }
      if (
        payment.provider !== PaymentProviderType.UPI_DEEP_LINK &&
        payment.provider !== PaymentProviderType.MANUAL_CASH
      ) {
        throw new BadRequestException(
          'Only manual cash, card POS, or UPI deep-link payments can be manually confirmed',
        );
      }
      if (payment.status === PaymentStatus.CAPTURED) {
        throw new ConflictException('Payment is already captured');
      }
      if (payment.status === PaymentStatus.FAILED) {
        throw new BadRequestException('Failed payments cannot be confirmed');
      }

      return this.reconcileCapturedPaymentTx(tx, {
        paymentId: payment.id,
        actorUserId,
        referenceNumber: dto.referenceNumber.trim(),
        eventType: 'MANUAL_CONFIRMED',
        rawPayload: dto.notes ? { notes: dto.notes.trim() } : undefined,
        now,
        ipAddress,
      });
    });

    this.broadcastSettlementEvents(result);

    return {
      payment: this.serializePayment(result.payment),
      invoice: serializeInvoice(result.invoice),
    };
  }

  async createRefund(
    tenant: TenantContext,
    paymentId: string,
    actorUserId: string,
    dto: CreateRefundDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    const existingDuplicate = await this.prisma.refund.findUnique({
      where: {
        branchId_idempotencyKey: {
          branchId,
          idempotencyKey: dto.idempotencyKey.trim(),
        },
      },
    });
    if (existingDuplicate) {
      return {
        isDuplicate: true,
        refund: {
          ...existingDuplicate,
          amount: formatMoney(existingDuplicate.amount),
        },
      };
    }

    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, branchId, restaurantId: tenant.restaurantId },
      select: {
        ...PAYMENT_SELECT,
        refunds: {
          where: { status: { in: [RefundStatus.PENDING, RefundStatus.PROCESSED] } },
          select: { amount: true },
        },
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found in this branch');
    }
    if (
      payment.status !== PaymentStatus.CAPTURED &&
      payment.status !== PaymentStatus.PARTIALLY_REFUNDED
    ) {
      throw new BadRequestException(
        'Only captured payments can be refunded',
      );
    }

    const alreadyRefunded = payment.refunds.reduce(
      (sum, r) => sum.add(r.amount),
      new Prisma.Decimal(0),
    );
    const maxRefundable = payment.amount.sub(alreadyRefunded);
    if (maxRefundable.lte(0)) {
      throw new ConflictException('Payment has already been fully refunded');
    }

    const refundAmount = (
      dto.amount !== undefined
        ? new Prisma.Decimal(dto.amount)
        : maxRefundable
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    if (refundAmount.lte(0) || refundAmount.gt(maxRefundable)) {
      throw new BadRequestException(
        `Refund amount must be between 0.01 and ${maxRefundable.toFixed(2)}`,
      );
    }

    let providerRefundId: string | null = null;
    let refundStatus: RefundStatus = RefundStatus.PROCESSED;

    const gateway = this.tryGetOnlineProvider(payment.provider);
    if (gateway && payment.providerPaymentId) {
      const gwResult = await gateway.createRefund({
        providerPaymentId: payment.providerPaymentId,
        amountInMajorUnits: refundAmount.toFixed(2),
        currency: payment.currency,
        reason: dto.reason.trim(),
        idempotencyKey: dto.idempotencyKey.trim(),
      });
      providerRefundId = gwResult.providerRefundId;
      refundStatus = gwResult.status;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const refund = await tx.refund.create({
        data: {
          restaurantId: tenant.restaurantId,
          branchId,
          invoiceId: payment.invoiceId,
          paymentId: payment.id,
          initiatedByUserId: actorUserId,
          idempotencyKey: dto.idempotencyKey.trim(),
          amount: refundAmount,
          reason: dto.reason.trim(),
          status: refundStatus,
          providerRefundId,
          processedAt:
            refundStatus === RefundStatus.PROCESSED ? now : null,
        },
      });

      const nextTotalRefundedForPayment = alreadyRefunded.add(refundAmount);
      const nextPaymentStatus = nextTotalRefundedForPayment.gte(payment.amount)
        ? PaymentStatus.REFUNDED
        : PaymentStatus.PARTIALLY_REFUNDED;

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: { status: nextPaymentStatus },
        select: PAYMENT_SELECT,
      });

      await tx.paymentTransaction.create({
        data: {
          restaurantId: tenant.restaurantId,
          paymentId: payment.id,
          eventType: 'REFUND',
          status: nextPaymentStatus,
          amount: refundAmount,
          providerTransactionId: providerRefundId,
          rawPayload: { reason: dto.reason.trim() },
        },
      });

      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: payment.invoiceId },
        select: { id: true, paidAmount: true, refundedAmount: true },
      });
      const nextInvoiceRefunded = invoice.refundedAmount.add(refundAmount);
      const nextInvoiceStatus = nextInvoiceRefunded.gte(invoice.paidAmount)
        ? InvoiceStatus.REFUNDED
        : undefined;

      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          refundedAmount: nextInvoiceRefunded,
          ...(nextInvoiceStatus ? { status: nextInvoiceStatus } : {}),
        },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'PAYMENT_REFUNDED',
          entityType: 'Refund',
          entityId: refund.id,
          metadata: {
            paymentId: payment.id,
            invoiceId: payment.invoiceId,
            amount: refundAmount.toFixed(2),
            reason: dto.reason.trim(),
          },
          ipAddress,
        },
        tx,
      );

      const updatedInvoice = await tx.invoice.findUniqueOrThrow({
        where: { id: payment.invoiceId },
        select: INVOICE_FULL_SELECT,
      });

      return { refund, updatedPayment, updatedInvoice };
    });

    this.kitchenGateway?.emitInvoiceUpdated({
      id: result.updatedInvoice.id,
      branchId: result.updatedInvoice.branchId,
      tableSessionId: result.updatedInvoice.tableSessionId,
    });
    this.kitchenGateway?.emitPaymentUpdated({
      id: result.updatedPayment.id,
      branchId: result.updatedPayment.branchId,
      invoiceId: result.updatedPayment.invoiceId,
      tableSessionId: result.updatedInvoice.tableSessionId,
    });

    return {
      isDuplicate: false,
      refund: {
        ...result.refund,
        amount: formatMoney(result.refund.amount),
      },
      payment: this.serializePayment(result.updatedPayment),
      invoice: serializeInvoice(result.updatedInvoice),
    };
  }

  // --------------------------------
  // CUSTOMER QR BILLING & PAYMENT INITIATION
  // --------------------------------

  async getOrIssueCustomerInvoice(qrToken: string, ipAddress?: string) {
    const sessionCtx = await this.tablesService.startOrJoinQrSession(
      qrToken,
      {},
      ipAddress,
    );

    const invoice = await this.billingService.issueOrGetSessionInvoice({
      restaurantId: sessionCtx.restaurant.id,
      branchId: sessionCtx.branch.id,
      tableSessionId: sessionCtx.session.id,
      ipAddress,
    });

    return {
      restaurant: sessionCtx.restaurant,
      branch: sessionCtx.branch,
      table: sessionCtx.table,
      invoice,
    };
  }

  async initiateCustomerPayment(
    qrToken: string,
    dto: CustomerCreatePaymentDto,
    ipAddress?: string,
  ) {
    if (dto.method === PaymentMethod.CASH || dto.method === PaymentMethod.OTHER) {
      throw new BadRequestException(
        'Cash payments must be recorded by restaurant staff at the counter',
      );
    }
    if (dto.provider === PaymentProviderType.MANUAL_CASH) {
      throw new BadRequestException('Invalid provider for customer self-pay');
    }

    const { invoice } = await this.getOrIssueCustomerInvoice(qrToken, ipAddress);

    return this.initiatePayment({
      restaurantId: invoice.restaurantId,
      branchId: invoice.branchId,
      invoiceId: invoice.id,
      actorUserId: null,
      idempotencyKey: dto.idempotencyKey,
      method: dto.method,
      provider: dto.provider,
      amount: dto.amount,
      tipAmount: dto.tipAmount,
      confirmImmediately: false,
      ipAddress,
    });
  }

  async getOrIssueDeliveryOrderInvoice(
    deliveryToken: string,
    orderId: string,
    trackingToken: string,
    ipAddress?: string,
  ) {
    const cleanDeliveryToken = deliveryToken.trim();
    const cleanTrackingToken = trackingToken.trim();
    if (!cleanDeliveryToken || !cleanTrackingToken) {
      throw new NotFoundException('Delivery order or tracking token is invalid');
    }

    const branch = await this.prisma.branch.findFirst({
      where: { deliveryToken: cleanDeliveryToken },
      select: {
        id: true,
        name: true,
        code: true,
        timezone: true,
        restaurant: {
          select: {
            id: true,
            name: true,
            slug: true,
            logoUrl: true,
            settings: {
              select: {
                currency: true,
                taxInclusivePrices: true,
                allowOnlineOrders: true,
                allowCashPayments: true,
              },
            },
          },
        },
      },
    });

    if (!branch) {
      throw new NotFoundException('Delivery link is invalid');
    }

    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        branchId: branch.id,
        restaurantId: branch.restaurant.id,
        trackingToken: cleanTrackingToken,
      },
      select: { id: true },
    });

    if (!order) {
      throw new NotFoundException('Delivery order not found for tracking token');
    }

    const invoice = await this.billingService.issueOrGetOrderInvoice({
      restaurantId: branch.restaurant.id,
      branchId: branch.id,
      orderId: order.id,
      ipAddress,
    });

    return {
      restaurant: {
        id: branch.restaurant.id,
        name: branch.restaurant.name,
        slug: branch.restaurant.slug,
        logoUrl: branch.restaurant.logoUrl,
        currency: branch.restaurant.settings?.currency ?? 'INR',
        taxInclusivePrices:
          branch.restaurant.settings?.taxInclusivePrices ?? false,
        allowOnlineOrders: branch.restaurant.settings?.allowOnlineOrders ?? true,
        allowCashPayments: branch.restaurant.settings?.allowCashPayments ?? true,
      },
      branch: {
        id: branch.id,
        name: branch.name,
        code: branch.code,
        timezone: branch.timezone,
      },
      invoice,
    };
  }

  async initiateDeliveryOrderPayment(
    deliveryToken: string,
    orderId: string,
    trackingToken: string,
    dto: CustomerCreatePaymentDto,
    ipAddress?: string,
  ) {
    if (dto.method === PaymentMethod.CASH || dto.method === PaymentMethod.OTHER) {
      throw new BadRequestException(
        'Cash payments must be settled with delivery staff or counter',
      );
    }
    if (dto.provider === PaymentProviderType.MANUAL_CASH) {
      throw new BadRequestException('Invalid provider for customer self-pay');
    }

    const { invoice } = await this.getOrIssueDeliveryOrderInvoice(
      deliveryToken,
      orderId,
      trackingToken,
      ipAddress,
    );

    return this.initiatePayment({
      restaurantId: invoice.restaurantId,
      branchId: invoice.branchId,
      invoiceId: invoice.id,
      actorUserId: null,
      idempotencyKey: dto.idempotencyKey,
      method: dto.method,
      provider: dto.provider,
      amount: dto.amount,
      tipAmount: dto.tipAmount,
      confirmImmediately: false,
      ipAddress,
    });
  }

  // --------------------------------
  // WEBHOOK VERIFICATION & RECONCILIATION
  // --------------------------------

  async handleWebhook(params: {
    providerParam: string;
    rawBody: Buffer;
    headers: Record<string, string | string[] | undefined>;
    ipAddress?: string;
  }) {
    const normalized = params.providerParam.trim().toUpperCase();
    const adapter = this.resolveWebhookAdapter(normalized);

    // 1. Verify HMAC signature before touching database
    const verified = adapter.verifyAndParseWebhook({
      rawBody: params.rawBody,
      headers: params.headers,
    });

    let rawJson: Prisma.InputJsonValue;
    try {
      rawJson = JSON.parse(params.rawBody.toString('utf8')) as Prisma.InputJsonValue;
    } catch {
      rawJson = {};
    }

    // 2. Deduplicate webhook event
    try {
      await this.prisma.paymentWebhookEvent.create({
        data: {
          provider: adapter.providerType,
          externalEventId: verified.externalEventId,
          signatureVerified: true,
          status: 'PROCESSING',
          payload: rawJson,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return {
          status: 'duplicate_ignored',
          externalEventId: verified.externalEventId,
        };
      }
      throw error;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: {
          provider: adapter.providerType,
          providerOrderId: verified.providerOrderId,
        },
        select: PAYMENT_SELECT,
      });

      if (!payment) {
        await tx.paymentWebhookEvent.update({
          where: {
            provider_externalEventId: {
              provider: adapter.providerType,
              externalEventId: verified.externalEventId,
            },
          },
          data: {
            status: 'ORPHAN_ORDER',
            errorMessage: `No payment matching providerOrderId=${verified.providerOrderId}`,
          },
        });
        throw new NotFoundException('Matching payment order not found');
      }

      if (verified.status === PaymentStatus.CAPTURED) {
        const expectedTotal = payment.amount.add(payment.tipAmount);
        const webhookAmount = new Prisma.Decimal(
          verified.amountInMajorUnits,
        ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        if (
          !webhookAmount.eq(expectedTotal) ||
          verified.currency.toUpperCase() !== payment.currency.toUpperCase()
        ) {
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: PaymentStatus.FAILED,
              providerPaymentId: verified.providerPaymentId,
              failureReason: `Amount/currency mismatch: expected ${payment.currency} ${expectedTotal.toFixed(2)}, got ${verified.currency} ${webhookAmount.toFixed(2)}`,
            },
          });
          await tx.paymentTransaction.create({
            data: {
              restaurantId: payment.restaurantId,
              paymentId: payment.id,
              eventType: 'WEBHOOK_AMOUNT_MISMATCH',
              status: PaymentStatus.FAILED,
              amount: webhookAmount,
              providerTransactionId: verified.providerPaymentId,
              rawPayload: rawJson,
            },
          });
          await tx.paymentWebhookEvent.update({
            where: {
              provider_externalEventId: {
                provider: adapter.providerType,
                externalEventId: verified.externalEventId,
              },
            },
            data: {
              status: 'AMOUNT_MISMATCH',
              errorMessage: 'Webhook amount or currency mismatch',
            },
          });
          return { outcome: 'amount_mismatch' as const, paymentId: payment.id };
        }

        if (payment.status === PaymentStatus.CAPTURED) {
          await tx.paymentWebhookEvent.update({
            where: {
              provider_externalEventId: {
                provider: adapter.providerType,
                externalEventId: verified.externalEventId,
              },
            },
            data: { status: 'ALREADY_CAPTURED' },
          });
          return { outcome: 'already_captured' as const, paymentId: payment.id };
        }

        const settled = await this.reconcileCapturedPaymentTx(tx, {
          paymentId: payment.id,
          providerPaymentId: verified.providerPaymentId,
          referenceNumber: verified.providerPaymentId ?? verified.externalEventId,
          eventType: 'WEBHOOK_CAPTURED',
          rawPayload: rawJson,
          now: new Date(),
          ipAddress: params.ipAddress,
        });

        await tx.paymentWebhookEvent.update({
          where: {
            provider_externalEventId: {
              provider: adapter.providerType,
              externalEventId: verified.externalEventId,
            },
          },
          data: { status: 'PROCESSED' },
        });

        return { outcome: 'captured' as const, settled };
      }

      if (verified.status === PaymentStatus.FAILED) {
        const updatedPayment = await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.FAILED,
            providerPaymentId: verified.providerPaymentId,
            failureReason: verified.failureReason ?? 'Payment failed at gateway',
          },
          select: PAYMENT_SELECT,
        });
        await tx.paymentTransaction.create({
          data: {
            restaurantId: payment.restaurantId,
            paymentId: payment.id,
            eventType: 'WEBHOOK_FAILED',
            status: PaymentStatus.FAILED,
            amount: new Prisma.Decimal(verified.amountInMajorUnits),
            providerTransactionId: verified.providerPaymentId,
            rawPayload: rawJson,
          },
        });
        await tx.paymentWebhookEvent.update({
          where: {
            provider_externalEventId: {
              provider: adapter.providerType,
              externalEventId: verified.externalEventId,
            },
          },
          data: { status: 'PROCESSED_FAILED' },
        });
        return { outcome: 'failed' as const, updatedPayment };
      }

      await tx.paymentWebhookEvent.update({
        where: {
          provider_externalEventId: {
            provider: adapter.providerType,
            externalEventId: verified.externalEventId,
          },
        },
        data: { status: 'IGNORED_AUTHORIZED' },
      });
      return { outcome: 'ignored' as const };
    });

    if (result.outcome === 'captured') {
      this.broadcastSettlementEvents(result.settled);
    }

    return {
      status: result.outcome,
      externalEventId: verified.externalEventId,
    };
  }

  // --------------------------------
  // SHARED INTERNALS
  // --------------------------------

  private async initiatePayment(params: {
    restaurantId: string;
    branchId: string;
    invoiceId: string;
    actorUserId: string | null;
    idempotencyKey: string;
    method: PaymentMethod;
    provider?: PaymentProviderType;
    amount?: number;
    tipAmount?: number;
    confirmImmediately: boolean;
    referenceNumber?: string;
    ipAddress?: string;
  }) {
    const trimmedKey = params.idempotencyKey.trim();
    const existingDuplicate = await this.prisma.payment.findUnique({
      where: {
        branchId_idempotencyKey: {
          branchId: params.branchId,
          idempotencyKey: trimmedKey,
        },
      },
      select: PAYMENT_SELECT,
    });
    if (existingDuplicate) {
      const existingInv = await this.prisma.invoice.findUniqueOrThrow({
        where: { id: existingDuplicate.invoiceId },
        select: INVOICE_FULL_SELECT,
      });
      return {
        isDuplicate: true,
        payment: this.serializePayment(existingDuplicate),
        invoice: serializeInvoice(existingInv),
      };
    }

    const invoiceMeta = await this.prisma.invoice.findFirst({
      where: {
        id: params.invoiceId,
        branchId: params.branchId,
        restaurantId: params.restaurantId,
      },
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        currency: true,
        totalAmount: true,
        paidAmount: true,
        tableSessionId: true,
        branch: {
          select: {
            upiVpa: true,
            upiPayeeName: true,
            restaurant: {
              select: {
                name: true,
                legalName: true,
                settings: {
                  select: {
                    allowCashPayments: true,
                    upiVpa: true,
                    upiPayeeName: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!invoiceMeta) {
      throw new NotFoundException('Invoice not found in this branch');
    }
    if (
      invoiceMeta.status === InvoiceStatus.PAID ||
      invoiceMeta.status === InvoiceStatus.VOID ||
      invoiceMeta.status === InvoiceStatus.REFUNDED
    ) {
      throw new ConflictException(
        `Cannot initiate payment for an invoice in ${invoiceMeta.status} status`,
      );
    }

    if (
      params.method === PaymentMethod.CASH &&
      invoiceMeta.branch.restaurant.settings?.allowCashPayments === false
    ) {
      throw new BadRequestException(
        'Cash payments are disabled for this restaurant',
      );
    }

    const balanceDue = invoiceMeta.totalAmount.sub(invoiceMeta.paidAmount);
    if (balanceDue.lte(0)) {
      throw new ConflictException('Invoice balance is already settled');
    }

    const principalAmount = (
      params.amount !== undefined ? new Prisma.Decimal(params.amount) : balanceDue
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const tipAmount = (
      params.tipAmount !== undefined
        ? new Prisma.Decimal(params.tipAmount)
        : new Prisma.Decimal(0)
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    if (principalAmount.lte(0) || principalAmount.gt(balanceDue)) {
      throw new BadRequestException(
        `Payment amount must be between 0.01 and remaining balance ${balanceDue.toFixed(2)}`,
      );
    }

    const resolvedProvider = this.resolveProviderForMethod(
      params.method,
      params.provider,
    );
    const chargeTotal = principalAmount.add(tipAmount);

    let providerOrderId: string | null = null;
    let paymentLinkUrl: string | null = null;
    let upiUri: string | null = null;
    let upiQrDataUrl: string | null = null;

    if (resolvedProvider === PaymentProviderType.UPI_DEEP_LINK) {
      const upiVpa =
        invoiceMeta.branch.upiVpa ||
        invoiceMeta.branch.restaurant.settings?.upiVpa;
      if (!upiVpa) {
        throw new BadRequestException(
          'Merchant UPI VPA (upiVpa) must be configured in branch or restaurant settings before generating UPI QR codes',
        );
      }
      const payeeName =
        invoiceMeta.branch.upiPayeeName ||
        invoiceMeta.branch.restaurant.settings?.upiPayeeName ||
        invoiceMeta.branch.restaurant.legalName ||
        invoiceMeta.branch.restaurant.name;

      const generated = await this.upiDeepLinkProvider.generateUpiQr({
        upiVpa,
        payeeName,
        amount: chargeTotal.toFixed(2),
        currency: invoiceMeta.currency,
        transactionRef: invoiceMeta.invoiceNumber,
        note: `Bill ${invoiceMeta.invoiceNumber}`,
      });
      upiUri = generated.upiUri;
      upiQrDataUrl = generated.qrDataUrl;
    } else {
      const online = this.tryGetOnlineProvider(resolvedProvider);
      if (online) {
        const orderRes = await online.createOrder({
          amountInMajorUnits: chargeTotal.toFixed(2),
          currency: invoiceMeta.currency,
          receiptNumber: invoiceMeta.invoiceNumber,
          invoiceId: invoiceMeta.id,
        });
        providerOrderId = orderRes.providerOrderId;
        paymentLinkUrl = orderRes.paymentLinkUrl ?? null;
      }
    }

    const shouldCaptureNow =
      resolvedProvider === PaymentProviderType.MANUAL_CASH &&
      params.confirmImmediately;

    const result = await this.prisma.$transaction(async (tx) => {
      const createdPayment = await tx.payment.create({
        data: {
          restaurantId: params.restaurantId,
          branchId: params.branchId,
          invoiceId: invoiceMeta.id,
          initiatedByUserId: params.actorUserId,
          idempotencyKey: trimmedKey,
          provider: resolvedProvider,
          method: params.method,
          status: PaymentStatus.PENDING,
          amount: principalAmount,
          tipAmount,
          currency: invoiceMeta.currency,
          providerOrderId,
          paymentLinkUrl,
          upiUri,
          upiQrDataUrl,
          referenceNumber: params.referenceNumber?.trim() || null,
        },
        select: PAYMENT_SELECT,
      });

      await tx.paymentTransaction.create({
        data: {
          restaurantId: params.restaurantId,
          paymentId: createdPayment.id,
          eventType: 'INITIATED',
          status: PaymentStatus.PENDING,
          amount: chargeTotal,
          providerTransactionId: providerOrderId,
        },
      });

      if (shouldCaptureNow) {
        const settled = await this.reconcileCapturedPaymentTx(tx, {
          paymentId: createdPayment.id,
          actorUserId: params.actorUserId ?? undefined,
          referenceNumber:
            params.referenceNumber?.trim() || `CASH-${Date.now()}`,
          eventType: 'COUNTER_CAPTURED',
          now: new Date(),
          ipAddress: params.ipAddress,
        });
        return { settled, capturedNow: true };
      }

      await this.auditService.record(
        {
          restaurantId: params.restaurantId,
          branchId: params.branchId,
          actorUserId: params.actorUserId ?? undefined,
          action: 'PAYMENT_INITIATED',
          entityType: 'Payment',
          entityId: createdPayment.id,
          metadata: {
            invoiceId: invoiceMeta.id,
            method: params.method,
            provider: resolvedProvider,
            amount: chargeTotal.toFixed(2),
          },
          ipAddress: params.ipAddress,
        },
        tx,
      );

      const currentInvoice = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceMeta.id },
        select: INVOICE_FULL_SELECT,
      });

      return {
        capturedNow: false,
        payment: createdPayment,
        invoice: currentInvoice,
      };
    });

    if (result.capturedNow && result.settled) {
      this.broadcastSettlementEvents(result.settled);
      return {
        isDuplicate: false,
        payment: this.serializePayment(result.settled.payment),
        invoice: serializeInvoice(result.settled.invoice),
      };
    }

    this.kitchenGateway?.emitPaymentUpdated({
      id: result.payment!.id,
      branchId: result.payment!.branchId,
      invoiceId: result.payment!.invoiceId,
      tableSessionId: invoiceMeta.tableSessionId,
    });

    return {
      isDuplicate: false,
      payment: this.serializePayment(result.payment!),
      invoice: serializeInvoice(result.invoice!),
    };
  }

  private async reconcileCapturedPaymentTx(
    tx: Prisma.TransactionClient,
    params: {
      paymentId: string;
      actorUserId?: string;
      providerPaymentId?: string | null;
      referenceNumber?: string | null;
      eventType: string;
      rawPayload?: Prisma.InputJsonValue;
      now: Date;
      ipAddress?: string;
    },
  ) {
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: params.paymentId },
      select: PAYMENT_SELECT,
    });

    const invoice = await tx.invoice.findUniqueOrThrow({
      where: { id: payment.invoiceId },
      select: {
        id: true,
        invoiceNumber: true,
        restaurantId: true,
        branchId: true,
        tableSessionId: true,
        status: true,
        totalAmount: true,
        paidAmount: true,
        tipAmount: true,
      },
    });

    if (
      invoice.status === InvoiceStatus.PAID ||
      invoice.status === InvoiceStatus.VOID
    ) {
      throw new ConflictException(
        `Cannot capture payment: invoice is already ${invoice.status}`,
      );
    }

    const remainingPrincipal = invoice.totalAmount.sub(invoice.paidAmount);
    if (payment.amount.gt(remainingPrincipal)) {
      throw new ConflictException(
        `Captured amount ${payment.amount.toFixed(2)} exceeds remaining invoice balance ${remainingPrincipal.toFixed(2)}`,
      );
    }

    const totalCharge = payment.amount.add(payment.tipAmount);
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.CAPTURED,
        ...(params.providerPaymentId
          ? { providerPaymentId: params.providerPaymentId }
          : {}),
        ...(params.referenceNumber
          ? { referenceNumber: params.referenceNumber }
          : {}),
        paidAt: params.now,
      },
      select: PAYMENT_SELECT,
    });

    await tx.paymentTransaction.create({
      data: {
        restaurantId: payment.restaurantId,
        paymentId: payment.id,
        eventType: params.eventType,
        status: PaymentStatus.CAPTURED,
        amount: totalCharge,
        providerTransactionId:
          params.providerPaymentId ?? params.referenceNumber ?? null,
        rawPayload: params.rawPayload,
      },
    });

    const nextTip = invoice.tipAmount.add(payment.tipAmount);
    const nextTotal = invoice.totalAmount.add(payment.tipAmount);
    const nextPaid = invoice.paidAmount.add(totalCharge);
    const nextBalance = nextTotal.sub(nextPaid);
    const isFullyPaid = nextBalance.lte(0);

    await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        tipAmount: nextTip,
        totalAmount: nextTotal,
        paidAmount: nextPaid,
        status: isFullyPaid
          ? InvoiceStatus.PAID
          : InvoiceStatus.PARTIALLY_PAID,
        ...(isFullyPaid ? { paidAt: params.now } : {}),
      },
    });

    let completedOrders: Array<ReturnType<typeof serializeOrder>> = [];
    if (isFullyPaid) {
      const servedOrders = await tx.order.findMany({
        where: {
          invoiceId: invoice.id,
          restaurantId: invoice.restaurantId,
          status: OrderStatus.SERVED,
        },
        select: { id: true },
      });

      if (servedOrders.length > 0) {
        const servedIds = servedOrders.map((o) => o.id);
        await tx.order.updateMany({
          where: { id: { in: servedIds } },
          data: { status: OrderStatus.COMPLETED, completedAt: params.now },
        });
        await tx.orderStatusHistory.createMany({
          data: servedIds.map((orderId) => ({
            restaurantId: invoice.restaurantId,
            orderId,
            fromStatus: OrderStatus.SERVED,
            toStatus: OrderStatus.COMPLETED,
            changedByUserId: params.actorUserId ?? null,
            reason: `Settled via paid invoice ${invoice.invoiceNumber}`,
          })),
        });
        const reloadedOrders = await tx.order.findMany({
          where: { id: { in: servedIds } },
          select: ORDER_FULL_SELECT,
        });
        completedOrders = reloadedOrders.map((o) => serializeOrder(o));
      }
    }

    await this.auditService.record(
      {
        restaurantId: invoice.restaurantId,
        branchId: invoice.branchId,
        actorUserId: params.actorUserId,
        action: 'PAYMENT_CAPTURED',
        entityType: 'Payment',
        entityId: payment.id,
        metadata: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          amount: totalCharge.toFixed(2),
          invoicePaidTotal: nextPaid.toFixed(2),
          isFullyPaid,
        },
        ipAddress: params.ipAddress,
      },
      tx,
    );

    const updatedInvoice = await tx.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      select: INVOICE_FULL_SELECT,
    });

    return {
      payment: updatedPayment,
      invoice: updatedInvoice,
      completedOrders,
    };
  }

  private broadcastSettlementEvents(settled: {
    payment: SelectedPayment;
    invoice: Prisma.InvoiceGetPayload<{ select: typeof INVOICE_FULL_SELECT }>;
    completedOrders: Array<ReturnType<typeof serializeOrder>>;
  }): void {
    this.kitchenGateway?.emitPaymentUpdated({
      id: settled.payment.id,
      branchId: settled.payment.branchId,
      invoiceId: settled.payment.invoiceId,
      tableSessionId: settled.invoice.tableSessionId,
    });
    this.kitchenGateway?.emitInvoiceUpdated({
      id: settled.invoice.id,
      branchId: settled.invoice.branchId,
      tableSessionId: settled.invoice.tableSessionId,
    });
    for (const order of settled.completedOrders) {
      this.kitchenGateway?.emitOrderUpdated(order);
    }
    if (settled.invoice.status === InvoiceStatus.PAID) {
      void this.notificationsService?.triggerPaymentReceiptAndFeedback({
        restaurantId: settled.invoice.restaurantId,
        branchId: settled.invoice.branchId,
        restaurantName: settled.invoice.sellerTradeName,
        paymentId: settled.payment.id,
        invoiceId: settled.invoice.id,
        invoiceNumber: settled.invoice.invoiceNumber,
        tableNumber: settled.invoice.tableNumber ?? '-',
        amount: formatMoney(
          settled.payment.amount.add(settled.payment.tipAmount),
        ),
        customerId: settled.invoice.customerId,
        customerPhone: settled.invoice.customerPhone,
      });
    }
  }

  private resolveProviderForMethod(
    method: PaymentMethod,
    requestedProvider?: PaymentProviderType,
  ): PaymentProviderType {
    if (requestedProvider) return requestedProvider;
    if (method === PaymentMethod.CASH) return PaymentProviderType.MANUAL_CASH;
    if (method === PaymentMethod.UPI_QR) return PaymentProviderType.UPI_DEEP_LINK;

    const defaultOnline =
      this.config.get<PaymentProviderType>('PAYMENT_DEFAULT_PROVIDER') ??
      PaymentProviderType.DEV_SANDBOX;
    return defaultOnline;
  }

  private tryGetOnlineProvider(
    provider: PaymentProviderType,
  ): OnlinePaymentProvider | null {
    if (provider === PaymentProviderType.DEV_SANDBOX) {
      return this.devSandboxProvider;
    }
    if (provider === PaymentProviderType.RAZORPAY) {
      return this.razorpayProvider;
    }
    if (provider === PaymentProviderType.CASHFREE) {
      return this.cashfreeProvider;
    }
    return null;
  }

  private resolveWebhookAdapter(providerParam: string): OnlinePaymentProvider {
    if (providerParam === PaymentProviderType.DEV_SANDBOX) {
      return this.devSandboxProvider;
    }
    if (providerParam === PaymentProviderType.RAZORPAY) {
      return this.razorpayProvider;
    }
    if (providerParam === PaymentProviderType.CASHFREE) {
      return this.cashfreeProvider;
    }
    throw new BadRequestException(`Unsupported webhook provider: ${providerParam}`);
  }

  private serializePayment(payment: SelectedPayment) {
    return {
      ...payment,
      amount: formatMoney(payment.amount),
      tipAmount: formatMoney(payment.tipAmount),
    };
  }

  private requireBranchId(tenant: TenantContext): string {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    return tenant.branchId;
  }
}
