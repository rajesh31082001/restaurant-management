import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  PaymentProviderType,
  PaymentStatus,
  RefundStatus,
} from '../../../generated/prisma/enums.js';

export interface CreateGatewayOrderInput {
  amountInMajorUnits: string;
  currency: string;
  receiptNumber: string;
  invoiceId: string;
  notes?: Record<string, string>;
}

export interface CreateGatewayOrderResult {
  providerOrderId: string;
  paymentLinkUrl?: string | null;
}

export interface VerifiedWebhookPayload {
  externalEventId: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  status: Extract<PaymentStatus, 'CAPTURED' | 'FAILED' | 'AUTHORIZED'>;
  amountInMajorUnits: string;
  currency: string;
  failureReason?: string | null;
}

export interface CreateGatewayRefundInput {
  providerPaymentId: string;
  amountInMajorUnits: string;
  currency: string;
  reason: string;
  idempotencyKey: string;
}

export interface CreateGatewayRefundResult {
  providerRefundId: string;
  status: RefundStatus;
}

export interface OnlinePaymentProvider {
  readonly providerType: PaymentProviderType;

  createOrder(
    input: CreateGatewayOrderInput,
  ): Promise<CreateGatewayOrderResult>;

  verifyAndParseWebhook(params: {
    rawBody: Buffer;
    headers: Record<string, string | string[] | undefined>;
  }): VerifiedWebhookPayload;

  createRefund(
    input: CreateGatewayRefundInput,
  ): Promise<CreateGatewayRefundResult>;
}

export function hmacSha256Hex(secret: string, payload: Buffer | string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function hmacSha256Base64(
  secret: string,
  payload: Buffer | string,
): string {
  return createHmac('sha256', secret).update(payload).digest('base64');
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const value = headers[name.toLowerCase()] ?? headers[name];
  if (Array.isArray(value)) return value[0];
  return value;
}
