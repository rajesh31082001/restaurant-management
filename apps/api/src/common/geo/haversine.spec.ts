import { describe, expect, it } from 'vitest';
import { haversineDistanceMeters } from './haversine.js';

describe('haversineDistanceMeters', () => {
  it('returns 0 for identical coordinates', () => {
    expect(haversineDistanceMeters(22.5726, 88.3639, 22.5726, 88.3639)).toBe(0);
  });

  it('computes short dine-in range distances accurately (~111m per 0.001 deg latitude)', () => {
    const distance = haversineDistanceMeters(22.5726, 88.3639, 22.5736, 88.3639);
    expect(distance).toBeGreaterThan(105);
    expect(distance).toBeLessThan(118);
  });

  it('computes kilometer-scale delivery distances accurately (~1.5km)', () => {
    // Park Street to Howrah approx ~3.5-4.5km
    const distance = haversineDistanceMeters(22.5535, 88.3521, 22.5839, 88.3426);
    expect(distance).toBeGreaterThan(3300);
    expect(distance).toBeLessThan(3700);
  });
});
