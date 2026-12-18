import {
  ConsentPurpose,
  NotificationCategory,
  NotificationEventType,
  NotificationStatus,
  NotificationTemplateStatus,
} from '../../generated/prisma/enums.js';

export interface ConsentSnapshot {
  purpose: ConsentPurpose;
  isGranted: boolean;
  revokedAt: Date | null;
}

export function requiredConsentPurposeForEvent(
  eventType: NotificationEventType,
  category: NotificationCategory,
): ConsentPurpose | null {
  if (
    category === NotificationCategory.STAFF_ALERT ||
    category === NotificationCategory.SERVICE_RECOVERY ||
    eventType === NotificationEventType.WAITER_ALERT ||
    eventType === NotificationEventType.LOW_STOCK_ALERT ||
    eventType === NotificationEventType.DAILY_SALES_REPORT ||
    eventType === NotificationEventType.SERVICE_RECOVERY_ALERT
  ) {
    return null;
  }

  if (
    category === NotificationCategory.MARKETING ||
    eventType === NotificationEventType.PROMOTIONAL_CAMPAIGN
  ) {
    return ConsentPurpose.MARKETING;
  }

  if (
    eventType === NotificationEventType.PAYMENT_CONFIRMATION ||
    eventType === NotificationEventType.RECEIPT_DELIVERY ||
    eventType === NotificationEventType.BILL_NOTIFICATION
  ) {
    return ConsentPurpose.RECEIPTS;
  }

  return ConsentPurpose.ORDER_UPDATES;
}

export function evaluateCustomerConsent(
  consents: readonly ConsentSnapshot[],
  requiredPurpose: ConsentPurpose | null,
):
  | { allowed: true }
  | {
      allowed: false;
      skipStatus:
        | typeof NotificationStatus.SKIPPED_NO_CONSENT
        | typeof NotificationStatus.SKIPPED_OPTED_OUT;
      reason: string;
    } {
  if (requiredPurpose === null) {
    return { allowed: true };
  }

  const record = consents.find((c) => c.purpose === requiredPurpose);
  if (!record) {
    return {
      allowed: false,
      skipStatus: NotificationStatus.SKIPPED_NO_CONSENT,
      reason: `Customer has not granted WhatsApp ${requiredPurpose} consent`,
    };
  }

  if (!record.isGranted || record.revokedAt !== null) {
    return {
      allowed: false,
      skipStatus: NotificationStatus.SKIPPED_OPTED_OUT,
      reason: `Customer opted out of WhatsApp ${requiredPurpose}`,
    };
  }

  return { allowed: true };
}

export function renderTemplateBody(
  bodyText: string,
  variables: Record<string, string>,
): string {
  return bodyText.replace(/\{\{(\w+)\}\}/g, (_match, key: string) =>
    variables[key] !== undefined ? variables[key] : '',
  );
}

export function extractOrderedTemplateParameters(
  variableOrder: unknown,
  variables: Record<string, string>,
): string[] {
  if (!Array.isArray(variableOrder)) return [];
  return variableOrder
    .filter((k): k is string => typeof k === 'string')
    .map((key) => variables[key] ?? '');
}

export function assertTemplateDispatchable(template: {
  approvalStatus: NotificationTemplateStatus;
  isActive: boolean;
  category: NotificationCategory;
}): { ok: true } | { ok: false; reason: string } {
  if (!template.isActive) {
    return { ok: false, reason: 'Notification template is inactive' };
  }
  if (template.approvalStatus !== NotificationTemplateStatus.APPROVED) {
    return {
      ok: false,
      reason: `WhatsApp template is ${template.approvalStatus} and requires Meta approval before sending`,
    };
  }
  return { ok: true };
}

const OPT_OUT_KEYWORDS = new Set([
  'STOP',
  'UNSUBSCRIBE',
  'OPTOUT',
  'OPT-OUT',
  'CANCEL',
  'END',
]);

export function isWhatsAppOptOutKeyword(text: string): boolean {
  const normalized = text.trim().toUpperCase();
  return OPT_OUT_KEYWORDS.has(normalized);
}
