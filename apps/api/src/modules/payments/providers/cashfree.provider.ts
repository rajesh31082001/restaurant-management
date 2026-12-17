import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PaymentProviderType,
  PaymentStatus,
  RefundStatus,
} from '../../../generated/prisma/enums.js';
import {
  hmacSha256Base64,
  readHeader,
  safeCompareStrings,
  type CreateGatewayOrderInput,
  type CreateGatewayOrderResult,
  type CreateGatewayRefundInput,
  type CreateGatewayRefundResult,
  type OnlinePaymentProvider,
  type VerifiedWebhookPayload,
} from './payment-provider.interface.js';

@Injectable()
export class CashfreePaymentProvider implements OnlinePaymentProvider {
  readonly providerType = PaymentProviderType.CASHFREE;

  constructor(private readonly config: ConfigService) {}

  private getConfig() {
    const clientId = this.config.get<string>('CASHFREE_CLIENT_ID')?.trim();
    const clientSecret = this.config
      .get<string>('CASHFREE_CLIENT_SECRET')
      ?.trim();
    if (!clientId || !clientSecret) {
      throw new ServiceUnavailableException(
        'Cashfree credentials (CASHFREE_CLIENT_ID, CASHFREE_CLIENT_SECRET) are not configured',
      );
    }
    const baseUrl =
      this.config.get<string>('CASHFREE_ENV') === 'PRODUCTION'
        ? 'https://api.cashfree.com/pg'
        : 'https://sandbox.cashfree.com/pg';
    return { clientId, clientSecret, baseUrl };
  }

  async createOrder(
    input: CreateGatewayOrderInput,
  ): Promise<CreateGatewayOrderResult> {
    const { clientId, clientSecret, baseUrl } = this.getConfig();
    const orderId = `cf_${input.receiptNumber.replace(/[^A-Za-z0-9_-]/g, '')}_${Date.now()}`;

    const response = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: {
        'x-client-id': clientId,
        'x-client-secret': clientSecret,
        'x-api-version': '2023-08-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        order_id: orderId,
        order_amount: Number.parseFloat(input.amountInMajorUnits),
        order_currency: input.currency,
        customer_details: {
          customer_id: input.invoiceId,
          customer_phone: '9999999999',
        },
        order_note: `Invoice ${input.receiptNumber}`,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new BadGatewayException(
        `Cashfree order creation failed (${response.status}): ${text}`,
      );
    }

    const data = (await response.json()) as {
      order_id: string;
      payment_session_id?: string;
    };
    return {
      providerOrderId: data.order_id,
      paymentLinkUrl: null,
    };
  }

  verifyAndParseWebhook(params: {
    rawBody: Buffer;
    headers: Record<string, string | string[] | undefined>;
  }): VerifiedWebhookPayload {
    const secret =
      this.config.get<string>('CASHFREE_WEBHOOK_SECRET')?.trim() ||
      this.config.get<string>('CASHFREE_CLIENT_SECRET')?.trim();

    if (!secret) {
      throw new ServiceUnavailableException(
        'CASHFREE_WEBHOOK_SECRET is not configured',
      );
    }

    const signature = readHeader(params.headers, 'x-webhook-signature');
    const timestamp = readHeader(params.headers, 'x-webhook-timestamp');
    if (!signature || !timestamp) {
      throw new UnauthorizedException(
        'Missing Cashfree x-webhook-signature or x-webhook-timestamp header',
      );
    }

    const signedContent = `${timestamp}${params.rawBody.toString('utf8')}`;
    const expected = hmacSha256Base64(secret, signedContent);
    if (!safeCompareStrings(signature.trim(), expected)) {
      throw new UnauthorizedException('Invalid Cashfree webhook signature');
    }

    const body = JSON.parse(params.rawBody.toString('utf8')) as {
      type?: string;
      data?: {
        order?: { order_id?: string };
        payment?: {
          cf_payment_id?: string | number;
          payment_amount?: number;
          payment_currency?: string;
          payment_status?: string;
          payment_message?: string;
        };
      };
    };

    const orderId = body.data?.order?.order_id;
    const payment = body.data?.payment;
    if (!orderId || typeof payment?.payment_amount !== 'number') {
      throw new BadRequestException(
        'Cashfree webhook payload missing order_id or payment_amount',
      );
    }

    const status =
      payment.payment_status === 'SUCCESS'
        ? PaymentStatus.CAPTURED
        : PaymentStatus.FAILED;

    return {
      externalEventId: `${body.type ?? 'cf'}_${String(payment.cf_payment_id ?? orderId)}`,
      providerOrderId: orderId,
      providerPaymentId: payment.cf_payment_id
        ? String(payment.cf_payment_id)
        : null,
      status,
      amountInMajorUnits: payment.payment_amount.toFixed(2),
      currency: payment.payment_currency ?? 'INR',
      failureReason: payment.payment_message ?? null,
    };
  }

  async createRefund(
    input: CreateGatewayRefundInput,
  ): Promise<CreateGatewayRefundResult> {
    const { clientId, clientSecret, baseUrl } = this.getConfig();
    const response = await fetch(
      `${baseUrl}/orders/${encodeURIComponent(input.providerPaymentId)}/refunds`,
      {
        method: 'POST',
        headers: {
          'x-client-id': clientId,
          'x-client-secret': clientSecret,
          'x-api-version': '2023-08-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          refund_amount: Number.parseFloat(input.amountInMajorUnits),
          refund_id: `ref_${input.idempotencyKey.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32)}`,
          refund_note: input.reason,
        }),
      },
    );

    if (!response.ok) {
      const text = await response.text();
      throw new BadGatewayException(
        `Cashfree refund failed (${response.status}): ${text}`,
      );
    }

    const data = (await response.json()) as {
      cf_refund_id?: string | number;
      refund_status?: string;
    };
    return {
      providerRefundId: String(data.cf_refund_id ?? input.idempotencyKey),
      status:
        data.refund_status === 'SUCCESS'
          ? RefundStatus.PROCESSED
          : RefundStatus.PENDING,
    };
  }
}
