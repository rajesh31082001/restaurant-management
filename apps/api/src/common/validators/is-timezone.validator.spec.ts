import { describe, expect, it } from 'vitest';
import { isValidIanaTimeZone } from './is-timezone.validator.js';

describe('isValidIanaTimeZone', () => {
  it('accepts valid IANA timezones', () => {
    expect(isValidIanaTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidIanaTimeZone('UTC')).toBe(true);
    expect(isValidIanaTimeZone('America/New_York')).toBe(true);
  });

  it('rejects invalid or empty timezones', () => {
    expect(isValidIanaTimeZone('')).toBe(false);
    expect(isValidIanaTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidIanaTimeZone(null)).toBe(false);
  });
});
