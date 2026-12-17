import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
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
export class DevSandboxPaymentProvider implements OnlinePaymentProvider {
  readonly providerType = PaymentProviderType.DEV_SANDBOX;

  constructor(private readonly config: ConfigService) {}

  private assertNotProduction(): void {
    if (this.config.get<string>('NODE_ENV') === 'production') {
      throw new ForbiddenException(
        'DEV_SANDBOX payment provider is disabled in production',
      );
    }
  }

  getWebhookSecret(): string {
    this.assertNotProduction();
    const configured = this.config.get<string>('PAYMENT_WEBHOOK_SECRET');
    if (configured) return configured;

    if (this.config.get<string>('NODE_ENV') === 'test') {
      return 'test_only_dev_sandbox_webhook_secret_32ch';
    }

    throw new ServiceUnavailableException(
      'PAYMENT_WEBHOOK_SECRET is not configured for DEV_SANDBOX',
    );
  }

  async createOrder(
    input: CreateGatewayOrderInput,
  ): Promise<CreateGatewayOrderResult> {
    this.assertNotProduction();
    const suffix = randomBytes(6).toString('hex');
    const providerOrderId = `sbx_order_${suffix}`;
    return {
      providerOrderId,
      paymentLinkUrl: `https://sandbox.local/checkout/${providerOrderId}?amount=${encodeURIComponent(input.amountInMajorUnits)}`,
    };
  }

  verifyAndParseWebhook(params: {
    rawBody: Buffer;
    headers: Record<string, string | string[] | undefined>;
  }): VerifiedWebhookPayload {
    this.assertNotProduction();
    const signature = readHeader(params.headers, 'x-sandbox-signature');
    if (!signature) {
      throw new UnauthorizedException('Missing x-sandbox-signature header');
    }

    const secret = this.getWebhookSecret();
    const expected = hmacSha256Hex(secret, params.rawBody);
    if (!safeCompareStrings(signature.trim().toLowerCase(), expected)) {
      throw new UnauthorizedException('Invalid DEV_SANDBOX webhook signature');
    }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(params.rawBody.toString('utf8')) as Record<
        string,
        unknown
      >;
    } catch {
      throw new BadRequestException('Malformed JSON webhook payload');
    }

    const externalEventId =
      typeof body.eventId === 'string' ? body.eventId : '';
    const providerOrderId =
      typeof body.providerOrderId === 'string' ? body.providerOrderId : '';
    const providerPaymentId =
      typeof body.providerPaymentId === 'string'
        ? body.providerPaymentId
        : null;
    const rawStatus = typeof body.status === 'string' ? body.status : '';
    const amountInMajorUnits =
      typeof body.amount === 'string'
        ? body.amount
        : typeof body.amount === 'number'
          ? body.amount.toFixed(2)
          : '';
    const currency = typeof body.currency === 'string' ? body.currency : 'INR';

    if (!externalEventId || !providerOrderId || !amountInMajorUnits) {
      throw new BadRequestException(
        'Webhook payload missing required eventId, providerOrderId, or amount',
      );
    }

    let status: VerifiedWebhookPayload['status'];
    if (rawStatus === 'CAPTURED') {
      status = PaymentStatus.CAPTURED;
    } else if (rawStatus === 'FAILED') {
      status = PaymentStatus.FAILED;
    } else if (rawStatus === 'AUTHORIZED') {
      status = PaymentStatus.AUTHORIZED;
    } else {
      throw new BadRequestException(`Unsupported webhook status: ${rawStatus}`);
    }

    return {
      externalEventId,
      providerOrderId,
      providerPaymentId,
      status,
      amountInMajorUnits,
      currency,
      failureReason:
        typeof body.failureReason === 'string' ? body.failureReason : null,
    };
  }

  async createRefund(
    _input: CreateGatewayRefundInput,
  ): Promise<CreateGatewayRefundResult> {
    this.assertNotProduction();
    return {
      providerRefundId: `sbx_refund_${randomBytes(6).toString('hex')}`,
      status: RefundStatus.PROCESSED,
    };
  }
}
