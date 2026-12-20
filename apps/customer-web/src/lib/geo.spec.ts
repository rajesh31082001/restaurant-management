import { describe, expect, it } from 'vitest';
import { evaluateCustomerLocationAccess } from './geo';

const baseBranch = {
  id: 'b1',
  name: 'Park Street',
  code: 'PARK',
  timezone: 'Asia/Kolkata',
  latitude: 22.5535,
  longitude: 88.3521,
  dineInMaxDistanceMeters: 150,
  deliveryMaxDistanceKm: 4,
  allowDeliveryOrders: true,
};

describe('evaluateCustomerLocationAccess', () => {
  it('allows dine-in without location when branch coordinates are unconfigured', () => {
    const access = evaluateCustomerLocationAccess({
      branch: { ...baseBranch, latitude: null, longitude: null },
      coords: null,
      locationStatus: 'denied',
    });
    expect(access.geofenceEnabled).toBe(false);
    expect(access.zone).toBe('UNCONFIGURED');
    expect(access.canDineIn).toBe(true);
  });

  it('allows dine-in and delivery when customer is inside dine-in radius', () => {
    const access = evaluateCustomerLocationAccess({
      branch: baseBranch,
      coords: { latitude: 22.5536, longitude: 88.3521 },
      locationStatus: 'granted',
    });
    expect(access.zone).toBe('DINE_IN');
    expect(access.canDineIn).toBe(true);
    expect(access.canDelivery).toBe(true);
  });

  it('blocks dine-in and switches to DELIVERY_ONLY when outside dine-in fence but inside delivery range', () => {
    const access = evaluateCustomerLocationAccess({
      branch: baseBranch,
      coords: { latitude: 22.5635, longitude: 88.3521 },
      locationStatus: 'granted',
    });
    expect(access.zone).toBe('DELIVERY_ONLY');
    expect(access.canDineIn).toBe(false);
    expect(access.canDelivery).toBe(true);
  });

  it('blocks all ordering when customer is outside delivery radius', () => {
    const access = evaluateCustomerLocationAccess({
      branch: baseBranch,
      coords: { latitude: 22.5726, longitude: 88.4339 },
      locationStatus: 'granted',
    });
    expect(access.zone).toBe('OUT_OF_RANGE');
    expect(access.canDineIn).toBe(false);
    expect(access.canDelivery).toBe(false);
  });
});
