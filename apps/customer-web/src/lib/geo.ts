import type { QrResolutionResponse } from '@/types/customer';

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export type CustomerGeofenceZone =
  | 'UNCONFIGURED'
  | 'CHECKING'
  | 'LOCATION_REQUIRED'
  | 'DINE_IN'
  | 'DELIVERY_ONLY'
  | 'OUT_OF_RANGE';

export interface CustomerLocationAccess {
  geofenceEnabled: boolean;
  zone: CustomerGeofenceZone;
  canDineIn: boolean;
  canDelivery: boolean;
  distanceMeters: number | null;
  dineInLimitMeters: number;
  deliveryLimitKm: number;
}

export function evaluateCustomerLocationAccess(params: {
  branch: QrResolutionResponse['branch'];
  coords: { latitude: number; longitude: number } | null;
  locationStatus: 'idle' | 'loading' | 'granted' | 'denied' | 'unavailable';
}): CustomerLocationAccess {
  const { branch, coords, locationStatus } = params;
  const dineInLimitMeters = branch.dineInMaxDistanceMeters ?? 150;
  const deliveryLimitKm = branch.deliveryMaxDistanceKm ?? 5;
  const allowDeliveryOrders = branch.allowDeliveryOrders ?? true;

  if (branch.latitude === null || branch.latitude === undefined || branch.longitude === null || branch.longitude === undefined) {
    return {
      geofenceEnabled: false,
      zone: 'UNCONFIGURED',
      canDineIn: true,
      canDelivery: allowDeliveryOrders,
      distanceMeters: null,
      dineInLimitMeters,
      deliveryLimitKm,
    };
  }

  if (!coords) {
    return {
      geofenceEnabled: true,
      zone: locationStatus === 'loading' ? 'CHECKING' : 'LOCATION_REQUIRED',
      canDineIn: false,
      canDelivery: false,
      distanceMeters: null,
      dineInLimitMeters,
      deliveryLimitKm,
    };
  }

  const distanceMeters = Math.round(
    haversineDistanceMeters(
      branch.latitude,
      branch.longitude,
      coords.latitude,
      coords.longitude,
    ),
  );
  const canDineIn = distanceMeters <= dineInLimitMeters;
  const canDelivery =
    allowDeliveryOrders && distanceMeters <= Math.round(deliveryLimitKm * 1000);

  const zone: CustomerGeofenceZone = canDineIn
    ? 'DINE_IN'
    : canDelivery
      ? 'DELIVERY_ONLY'
      : 'OUT_OF_RANGE';

  return {
    geofenceEnabled: true,
    zone,
    canDineIn,
    canDelivery,
    distanceMeters,
    dineInLimitMeters,
    deliveryLimitKm,
  };
}
