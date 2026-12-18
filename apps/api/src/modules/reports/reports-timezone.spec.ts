import { describe, expect, it } from 'vitest';
import {
  formatDateInTimeZone,
  getWeekBucketKey,
  getZonedDayRangeUtc,
  isAtDailyReportHour,
  localMidnightToUtc,
} from './reports-timezone.js';

describe('reports-timezone helpers', () => {
  it('converts Asia/Kolkata calendar date boundaries accurately to UTC', () => {
    // 2026-12-18 00:00:00 IST === 2026-12-17 18:30:00.000 UTC
    const midnightIst = localMidnightToUtc('2026-12-18', 'Asia/Kolkata');
    expect(midnightIst.toISOString()).toBe('2026-12-17T18:30:00.000Z');

    const range = getZonedDayRangeUtc(
      '2026-12-18',
      '2026-12-18',
      'Asia/Kolkata',
    );
    expect(range.startUtc.toISOString()).toBe('2026-12-17T18:30:00.000Z');
    expect(range.endUtcExclusive.toISOString()).toBe('2026-12-18T18:30:00.000Z');
  });

  it('detects 11 PM in the configured branch timezone cleanly', () => {
    // 17:30 UTC === 23:00 IST (Asia/Kolkata)
    const istElevenPm = new Date('2026-12-18T17:30:00.000Z');
    expect(formatDateInTimeZone(istElevenPm, 'Asia/Kolkata')).toBe(
      '2026-12-18',
    );
    expect(isAtDailyReportHour(istElevenPm, 'Asia/Kolkata', 23)).toBe(true);
    expect(isAtDailyReportHour(istElevenPm, 'UTC', 23)).toBe(false);
  });

  it('computes Monday-start ISO week buckets', () => {
    // 2026-12-18 is a Friday -> Monday of week is 2026-12-14
    expect(getWeekBucketKey('2026-12-18')).toBe('2026-12-14');
    // 2026-12-20 is a Sunday -> Monday of week is 2026-12-14
    expect(getWeekBucketKey('2026-12-20')).toBe('2026-12-14');
  });
});
