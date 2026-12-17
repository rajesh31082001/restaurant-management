import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { PaymentStatus } from '../../../generated/prisma/enums.js';
import { DevSandboxPaymentProvider } from './dev-sandbox.provider.js';
import { hmacSha256Hex } from './payment-provider.interface.js';
import { UpiDeepLinkProvider } from './upi-deep-link.provider.js';

describe('UpiDeepLinkProvider & DevSandboxPaymentProvider', () => {
  it('generates NPCI upi://pay deep link and PNG QR data URL', async () => {
    const provider = new UpiDeepLinkProvider();
    const { upiUri, qrDataUrl } = await provider.generateUpiQr({
      upiVpa: 'spicegarden@okaxis',
      payeeName: 'Spice Garden Kitchen',
      amount: '441.00',
      currency: 'INR',
      transactionRef: 'INV-202612-AA11BB',
      note: 'Bill INV-202612-AA11BB',
    });

    expect(upiUri).toContain('upi://pay?');
    expect(upiUri).toContain('pa=spicegarden%40okaxis');
    expect(upiUri).toContain('pn=Spice%20Garden%20Kitchen');
    expect(upiUri).toContain('am=441.00');
    expect(upiUri).toContain('cu=INR');
    expect(upiUri).toContain('tr=INV-202612-AA11BB');
    expect(qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('verifies HMAC-SHA256 webhook signatures and blocks DEV_SANDBOX in production', () => {
    const devConfig = {
      get: vi.fn((key: string) => {
        if (key === 'NODE_ENV') return 'test';
        if (key === 'PAYMENT_WEBHOOK_SECRET') return 'super_secret_webhook_key_12345';
        return undefined;
      }),
    } as unknown as ConfigService;

    const sandbox = new DevSandboxPaymentProvider(devConfig);
    const payloadBuf = Buffer.from(
      JSON.stringify({
        eventId: 'evt_101',
        providerOrderId: 'sbx_order_abc',
        providerPaymentId: 'sbx_pay_xyz',
        status: 'CAPTURED',
        amount: '441.00',
        currency: 'INR',
      }),
      'utf8',
    );
    const validSig = hmacSha256Hex('super_secret_webhook_key_12345', payloadBuf);

    const parsed = sandbox.verifyAndParseWebhook({
      rawBody: payloadBuf,
      headers: { 'x-sandbox-signature': validSig },
    });
    expect(parsed.status).toBe(PaymentStatus.CAPTURED);
    expect(parsed.amountInMajorUnits).toBe('441.00');

    expect(() =>
      sandbox.verifyAndParseWebhook({
        rawBody: payloadBuf,
        headers: { 'x-sandbox-signature': '0'.repeat(64) },
      }),
    ).toThrow(UnauthorizedException);

    const prodConfig = {
      get: vi.fn((key: string) =>
        key === 'NODE_ENV' ? 'production' : 'super_secret_webhook_key_12345',
      ),
    } as unknown as ConfigService;
    const prodSandbox = new DevSandboxPaymentProvider(prodConfig);
    expect(() =>
      prodSandbox.verifyAndParseWebhook({
        rawBody: payloadBuf,
        headers: { 'x-sandbox-signature': validSig },
      }),
    ).toThrow(ForbiddenException);
  });
});
