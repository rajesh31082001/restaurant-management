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
  hmacSha256Hex,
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
export class RazorpayPaymentProvider implements OnlinePaymentProvider {
  readonly providerType = PaymentProviderType.RAZORPAY;

  constructor(private readonly config: ConfigService) {}

  private getCredentials(): { keyId: string; keySecret: string } {
    const keyId = this.config.get<string>('RAZORPAY_KEY_ID')?.trim();
    const keySecret = this.config.get<string>('RAZORPAY_KEY_SECRET')?.trim();
    if (!keyId || !keySecret) {
      throw new ServiceUnavailableException(
        'Razorpay credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured',
      );
    }
    return { keyId, keySecret };
  }

  async createOrder(
    input: CreateGatewayOrderInput,
  ): Promise<CreateGatewayOrderResult> {
    const { keyId, keySecret } = this.getCredentials();
    const amountPaise = Math.round(
      Number.parseFloat(input.amountInMajorUnits) * 100,
    );
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: input.currency,
        receipt: input.receiptNumber,
        notes: input.notes ?? {},
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new BadGatewayException(
        `Razorpay order creation failed (${response.status}): ${text}`,
      );
    }

    const data = (await response.json()) as { id: string };
    return {
      providerOrderId: data.id,
      paymentLinkUrl: null,
    };
  }

  verifyAndParseWebhook(params: {
    rawBody: Buffer;
    headers: Record<string, string | string[] | undefined>;
  }): VerifiedWebhookPayload {
    const secret = this.config.get<string>('RAZORPAY_WEBHOOK_SECRET')?.trim();
    if (!secret) {
      throw new ServiceUnavailableException(
        'RAZORPAY_WEBHOOK_SECRET is not configured',
      );
    }

    const signature = readHeader(params.headers, 'x-razorpay-signature');
    if (!signature) {
      throw new UnauthorizedException('Missing x-razorpay-signature header');
    }

    const expected = hmacSha256Hex(secret, params.rawBody);
    if (!safeCompareStrings(signature.trim().toLowerCase(), expected)) {
      throw new UnauthorizedException('Invalid Razorpay webhook signature');
    }

    const body = JSON.parse(params.rawBody.toString('utf8')) as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            currency?: string;
            error_description?: string;
          };
        };
      };
    };

    const entity = body.payload?.payment?.entity;
    const headerEventId = readHeader(params.headers, 'x-razorpay-event-id');
    const externalEventId =
      headerEventId ??
      `${body.event ?? 'event'}_${entity?.id ?? entity?.order_id ?? 'unknown'}`;

    if (!entity?.order_id || typeof entity.amount !== 'number') {
      throw new BadRequestException(
        'Razorpay webhook payload missing payment entity order_id or amount',
      );
    }

    const status =
      body.event === 'payment.captured'
        ? PaymentStatus.CAPTURED
        : body.event === 'payment.failed'
          ? PaymentStatus.FAILED
          : PaymentStatus.AUTHORIZED;

    return {
      externalEventId,
      providerOrderId: entity.order_id,
      providerPaymentId: entity.id ?? null,
      status,
      amountInMajorUnits: (entity.amount / 100).toFixed(2),
      currency: entity.currency ?? 'INR',
      failureReason: entity.error_description ?? null,
    };
  }

  async createRefund(
    input: CreateGatewayRefundInput,
  ): Promise<CreateGatewayRefundResult> {
    const { keyId, keySecret } = this.getCredentials();
    const amountPaise = Math.round(
      Number.parseFloat(input.amountInMajorUnits) * 100,
    );
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const response = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.providerPaymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          notes: { reason: input.reason },
        }),
      },
    );

    if (!response.ok) {
      const text = await response.text();
      throw new BadGatewayException(
        `Razorpay refund failed (${response.status}): ${text}`,
      );
    }

    const data = (await response.json()) as { id: string; status?: string };
    return {
      providerRefundId: data.id,
      status:
        data.status === 'processed'
          ? RefundStatus.PROCESSED
          : RefundStatus.PENDING,
    };
  }
}
