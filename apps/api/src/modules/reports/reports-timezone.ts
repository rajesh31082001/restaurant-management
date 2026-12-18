export interface ZonedDateParts {
  dateStr: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function getZonedDateParts(
  date: Date,
  timeZone: string,
): ZonedDateParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const val = parts.find((p) => p.type === type)?.value;
    return val ? Number.parseInt(val, 10) : 0;
  };

  const year = lookup('year');
  const month = lookup('month');
  const day = lookup('day');
  const hour = lookup('hour') % 24;
  const minute = lookup('minute');
  const second = lookup('second');

  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    dateStr: `${year}-${pad(month)}-${pad(day)}`,
    year,
    month,
    day,
    hour,
    minute,
    second,
  };
}

export function formatDateInTimeZone(date: Date, timeZone: string): string {
  return getZonedDateParts(date, timeZone).dateStr;
}

export function localMidnightToUtc(dateStr: string, timeZone: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: ${dateStr}`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);

  let candidateMs = Date.UTC(year, month - 1, day, 0, 0, 0);
  for (let pass = 0; pass < 2; pass++) {
    const zoned = getZonedDateParts(new Date(candidateMs), timeZone);
    const zonedAsUtcMs = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
    );
    const targetUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0);
    const diff = zonedAsUtcMs - targetUtcMs;
    if (diff === 0) break;
    candidateMs -= diff;
  }

  return new Date(candidateMs);
}

export function getZonedDayRangeUtc(
  startDateStr: string,
  endDateStr: string,
  timeZone: string,
): { startUtc: Date; endUtcExclusive: Date } {
  const startUtc = localMidnightToUtc(startDateStr, timeZone);
  const endParts = localMidnightToUtc(endDateStr, timeZone);
  // Step one calendar day past endDateStr so DST 23h/25h days stay exact
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDateStr.trim());
  if (!match) {
    return {
      startUtc,
      endUtcExclusive: new Date(endParts.getTime() + 24 * 60 * 60 * 1000),
    };
  }
  const nextCal = new Date(
    Date.UTC(
      Number.parseInt(match[1], 10),
      Number.parseInt(match[2], 10) - 1,
      Number.parseInt(match[3], 10) + 1,
    ),
  );
  const pad = (n: number) => String(n).padStart(2, '0');
  const nextDateStr = `${nextCal.getUTCFullYear()}-${pad(nextCal.getUTCMonth() + 1)}-${pad(nextCal.getUTCDate())}`;
  const endUtcExclusive = localMidnightToUtc(nextDateStr, timeZone);

  return { startUtc, endUtcExclusive };
}

export function isAtDailyReportHour(
  date: Date,
  timeZone: string,
  targetHour = 23,
): boolean {
  return getZonedDateParts(date, timeZone).hour === targetHour;
}

export function getWeekBucketKey(dateStr: string): string {
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const dt = new Date(
    Date.UTC(
      Number.parseInt(yearStr, 10),
      Number.parseInt(monthStr, 10) - 1,
      Number.parseInt(dayStr, 10),
    ),
  );
  const dayOfWeek = dt.getUTCDay(); // 0 = Sun
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  dt.setUTCDate(dt.getUTCDate() + diffToMonday);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}
