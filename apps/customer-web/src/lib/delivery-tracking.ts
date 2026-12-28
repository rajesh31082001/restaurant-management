export interface StoredDeliveryOrderRef {
  orderId: string;
  trackingToken: string;
}

function storageKey(scopeKey: string): string {
  return `restro_delivery_refs_${scopeKey}`;
}

export function readStoredDeliveryRefs(
  scopeKey: string,
): StoredDeliveryOrderRef[] {
  if (typeof window === 'undefined' || !scopeKey) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(scopeKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is StoredDeliveryOrderRef =>
        Boolean(entry) &&
        typeof (entry as StoredDeliveryOrderRef).orderId === 'string' &&
        typeof (entry as StoredDeliveryOrderRef).trackingToken === 'string',
    );
  } catch {
    return [];
  }
}

export function saveStoredDeliveryRef(
  scopeKey: string,
  orderId: string,
  trackingToken: string,
): StoredDeliveryOrderRef[] {
  const existing = readStoredDeliveryRefs(scopeKey).filter(
    (entry) => entry.orderId !== orderId,
  );
  const next = [{ orderId, trackingToken }, ...existing].slice(0, 20);
  if (typeof window !== 'undefined' && scopeKey) {
    try {
      window.localStorage.setItem(storageKey(scopeKey), JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function findTrackingTokenForOrder(
  scopeKey: string,
  orderId: string,
): string | null {
  return (
    readStoredDeliveryRefs(scopeKey).find((entry) => entry.orderId === orderId)
      ?.trackingToken ?? null
  );
}
