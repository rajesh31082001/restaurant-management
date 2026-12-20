import type {
  CustomerInvoice,
  CustomerOrder,
  DietaryType,
  FeedbackSubmissionResponse,
  PlaceOrderPayload,
  PublicBranchMenuResponse,
  QrResolutionResponse,
  SessionOrdersResponse,
  SpiceLevel,
  SubmitFeedbackPayload,
} from '@/types/customer';
import { apiFetch } from './api-client';

export function resolveQrToken(token: string): Promise<QrResolutionResponse> {
  return apiFetch<QrResolutionResponse>(
    `/qr/resolve/${encodeURIComponent(token)}`,
  );
}

export function fetchPublicBranchMenu(
  branchId: string,
  filters: {
    categoryId?: string;
    dietaryType?: DietaryType;
    spiceLevel?: SpiceLevel;
    search?: string;
  } = {},
): Promise<PublicBranchMenuResponse> {
  const params = new URLSearchParams();
  if (filters.categoryId) params.set('categoryId', filters.categoryId);
  if (filters.dietaryType) params.set('dietaryType', filters.dietaryType);
  if (filters.spiceLevel) params.set('spiceLevel', filters.spiceLevel);
  if (filters.search?.trim()) params.set('search', filters.search.trim());

  const qs = params.toString();
  return apiFetch<PublicBranchMenuResponse>(
    `/branches/${encodeURIComponent(branchId)}/menu/public${qs ? `?${qs}` : ''}`,
  );
}

export function placeCustomerOrder(
  token: string,
  payload: PlaceOrderPayload,
): Promise<{ isDuplicate: boolean; order: CustomerOrder }> {
  return apiFetch<{ isDuplicate: boolean; order: CustomerOrder }>(
    `/qr/resolve/${encodeURIComponent(token)}/orders`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function fetchSessionOrders(
  token: string,
): Promise<SessionOrdersResponse> {
  return apiFetch<SessionOrdersResponse>(
    `/qr/resolve/${encodeURIComponent(token)}/orders`,
  );
}

export function callWaiter(
  token: string,
  reason?: string,
): Promise<{ id: string; status: string; reason: string; createdAt: string }> {
  return apiFetch(
    `/qr/resolve/${encodeURIComponent(token)}/waiter-call`,
    {
      method: 'POST',
      body: JSON.stringify(reason ? { reason } : {}),
    },
  );
}

export function requestBill(
  token: string,
  notes?: string,
): Promise<{ id: string; status: string }> {
  return apiFetch(
    `/qr/resolve/${encodeURIComponent(token)}/bill-request`,
    {
      method: 'POST',
      body: JSON.stringify(notes ? { notes } : {}),
    },
  );
}

export function fetchCustomerInvoice(
  token: string,
): Promise<{ invoice: CustomerInvoice }> {
  return apiFetch<{ invoice: CustomerInvoice }>(
    `/qr/resolve/${encodeURIComponent(token)}/invoice`,
  );
}

export function initiateCustomerUpiQrPayment(
  token: string,
  idempotencyKey: string,
): Promise<{
  payment: {
    id: string;
    status: string;
    amount: string;
    upiUri: string | null;
    upiQrDataUrl: string | null;
  };
  invoice: CustomerInvoice;
}> {
  return apiFetch(`/qr/resolve/${encodeURIComponent(token)}/payments`, {
    method: 'POST',
    body: JSON.stringify({
      idempotencyKey,
      method: 'UPI_QR',
      provider: 'UPI_DEEP_LINK',
    }),
  });
}

export function submitCustomerFeedback(
  token: string,
  payload: SubmitFeedbackPayload,
): Promise<FeedbackSubmissionResponse> {
  return apiFetch<FeedbackSubmissionResponse>(
    `/qr/resolve/${encodeURIComponent(token)}/feedback`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function trackGoogleReviewClick(
  token: string,
  feedbackId: string,
): Promise<{
  tracked: boolean;
  feedbackId: string;
  googleReviewClickedAt: string;
  googleReviewUrl: string | null;
}> {
  return apiFetch(
    `/qr/resolve/${encodeURIComponent(token)}/feedback/${encodeURIComponent(feedbackId)}/google-review-click`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    },
  );
}
