import { randomBytes } from 'node:crypto';

export function generateDeliveryToken(): string {
  return `dlv_${randomBytes(16).toString('base64url')}`;
}

export function generateOrderTrackingToken(): string {
  return `trk_${randomBytes(16).toString('base64url')}`;
}
