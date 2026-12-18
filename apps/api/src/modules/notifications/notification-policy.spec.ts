import { createHmac } from 'node:crypto';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import {
  ConsentPurpose,
  NotificationCategory,
  NotificationEventType,
  NotificationStatus,
  NotificationTemplateStatus,
} from '../../generated/prisma/enums.js';
import { DevWhatsAppProvider } from '../integrations/whatsapp/dev-whatsapp.provider.js';
import { MetaWhatsAppProvider } from '../integrations/whatsapp/meta-whatsapp.provider.js';
import {
  assertTemplateDispatchable,
  evaluateCustomerConsent,
  isWhatsAppOptOutKeyword,
  renderTemplateBody,
  requiredConsentPurposeForEvent,
} from './notification-policy.js';

describe('WhatsApp notification policy & providers', () => {
  it('separates utility, marketing, and internal staff alert consent requirements', () => {
    expect(
      requiredConsentPurposeForEvent(
        NotificationEventType.ORDER_READY,
        NotificationCategory.UTILITY,
      ),
    ).toBe(ConsentPurpose.ORDER_UPDATES);

    expect(
      requiredConsentPurposeForEvent(
        NotificationEventType.RECEIPT_DELIVERY,
        NotificationCategory.UTILITY,
      ),
    ).toBe(ConsentPurpose.RECEIPTS);

    expect(
      requiredConsentPurposeForEvent(
        NotificationEventType.PROMOTIONAL_CAMPAIGN,
        NotificationCategory.MARKETING,
      ),
    ).toBe(ConsentPurpose.MARKETING);

    expect(
      requiredConsentPurposeForEvent(
        NotificationEventType.WAITER_ALERT,
        NotificationCategory.STAFF_ALERT,
      ),
    ).toBeNull();
  });

  it('distinguishes granted, missing consent, and opted-out states and renders template variables', () => {
    expect(
      evaluateCustomerConsent([], ConsentPurpose.MARKETING),
    ).toEqual(
      expect.objectContaining({
        allowed: false,
        skipStatus: NotificationStatus.SKIPPED_NO_CONSENT,
      }),
    );

    expect(
      evaluateCustomerConsent(
        [
          {
            purpose: ConsentPurpose.MARKETING,
            isGranted: false,
            revokedAt: new Date(),
          },
        ],
        ConsentPurpose.MARKETING,
      ),
    ).toEqual(
      expect.objectContaining({
        allowed: false,
        skipStatus: NotificationStatus.SKIPPED_OPTED_OUT,
      }),
    );

    expect(
      evaluateCustomerConsent(
        [
          {
            purpose: ConsentPurpose.ORDER_UPDATES,
            isGranted: true,
            revokedAt: null,
          },
        ],
        ConsentPurpose.ORDER_UPDATES,
      ),
    ).toEqual({ allowed: true });

    const text = renderTemplateBody(
      'Order received for Table {{table}}. Ready in about {{ready_in}} minutes.',
      { table: 'T-05', ready_in: '18' },
    );
    expect(text).toBe('Order received for Table T-05. Ready in about 18 minutes.');

    expect(
      assertTemplateDispatchable({
        approvalStatus: NotificationTemplateStatus.PENDING_APPROVAL,
        isActive: true,
        category: NotificationCategory.MARKETING,
      }).ok,
    ).toBe(false);

    expect(isWhatsAppOptOutKeyword('stop')).toBe(true);
    expect(isWhatsAppOptOutKeyword('unsubscribe')).toBe(true);
    expect(isWhatsAppOptOutKeyword('menu please')).toBe(false);
  });

  it('verifies Meta webhook HMAC signatures and blocks DevWhatsAppProvider in production', async () => {
    const config = {
      get: vi.fn((key: string) => {
        if (key === 'WHATSAPP_APP_SECRET') return 'meta_app_secret_123456';
        if (key === 'NODE_ENV') return 'production';
        return undefined;
      }),
    } as unknown as ConfigService;

    const meta = new MetaWhatsAppProvider(config);
    const bodyBuf = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account' }));
    const validSig =
      'sha256=' +
      createHmac('sha256', 'meta_app_secret_123456').update(bodyBuf).digest('hex');

    expect(() => meta.verifyWebhookSignature(bodyBuf, validSig)).not.toThrow();
    expect(() =>
      meta.verifyWebhookSignature(bodyBuf, `sha256=${'0'.repeat(64)}`),
    ).toThrow(UnauthorizedException);

    const dev = new DevWhatsAppProvider(config);
    await expect(
      dev.sendTemplateMessage({
        toPhoneNumber: '+919876543210',
        templateName: 'order_confirmation_v1',
        languageCode: 'en',
        bodyParameters: ['ORD-1', 'T-01', '20'],
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
