import {
  addDays,
  differenceInCalendarDays,
  endOfDay,
  endOfMonth,
  format,
  isSameDay,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from 'date-fns';

export type DateRangePreset = '7d' | '30d' | 'mtd' | 'custom';

export interface DateInterval {
  start: Date;
  end: Date;
}

export interface AnalyticsDateRangeResult {
  currentInterval: DateInterval;
  previousInterval: DateInterval;
  dayCount: number;
}

/**
 * Strictly parses a YYYY-MM-DD calendar date string in local time.
 * Rejects empty strings, partial text, and rollover dates (e.g. Feb 30).
 */
export function parseYmdSafe(ymd: string | undefined | null): Date | null {
  if (!ymd || typeof ymd !== 'string') return null;
  const trimmed = ymd.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const parsed = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
}

/**
 * Formats a local Date into canonical YYYY-MM-DD string.
 */
export function toYmdString(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

/**
 * Formats an inclusive date interval concisely for toolbar triggers & labels.
 */
export function formatRangeDisplay(start: Date, end: Date): string {
  if (isSameDay(start, end)) {
    return format(start, 'MMM d, yyyy');
  }
  if (start.getFullYear() === end.getFullYear()) {
    return `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`;
  }
  return `${format(start, 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`;
}

/**
 * Computes inclusive current & matched comparison intervals for Analytics & Insights.
 */
export function computeDateRangeIntervals(params: {
  preset: DateRangePreset;
  customStartDate?: string;
  customEndDate?: string;
  referenceDate?: Date;
}): AnalyticsDateRangeResult {
  const now = params.referenceDate ? new Date(params.referenceDate) : new Date();
  const todayEnd = endOfDay(now);

  let start: Date;
  let end: Date = todayEnd;
  let prevStart: Date;
  let prevEnd: Date;

  if (params.preset === '7d') {
    start = startOfDay(subDays(now, 6));
    end = todayEnd;
    prevEnd = endOfDay(subDays(start, 1));
    prevStart = startOfDay(subDays(prevEnd, 6));
  } else if (params.preset === '30d') {
    start = startOfDay(subDays(now, 29));
    end = todayEnd;
    prevEnd = endOfDay(subDays(start, 1));
    prevStart = startOfDay(subDays(prevEnd, 29));
  } else if (params.preset === 'mtd') {
    start = startOfMonth(now);
    end = todayEnd;

    const prevMonthStart = startOfMonth(subMonths(now, 1));
    const prevMonthEndCap = endOfMonth(prevMonthStart);
    const daysElapsed = Math.max(0, differenceInCalendarDays(todayEnd, start));
    const candidatePrevEnd = endOfDay(addDays(prevMonthStart, daysElapsed));

    prevStart = prevMonthStart;
    prevEnd = candidatePrevEnd > prevMonthEndCap ? prevMonthEndCap : candidatePrevEnd;
  } else {
    const parsedStart = parseYmdSafe(params.customStartDate) || startOfDay(subDays(now, 29));
    const parsedEnd = parseYmdSafe(params.customEndDate) || startOfDay(now);

    const [orderedStart, orderedEnd] =
      parsedStart <= parsedEnd ? [parsedStart, parsedEnd] : [parsedEnd, parsedStart];

    start = startOfDay(orderedStart);
    end = endOfDay(orderedEnd);

    const spanDays = Math.max(0, differenceInCalendarDays(end, start));
    prevEnd = endOfDay(subDays(start, 1));
    prevStart = startOfDay(subDays(prevEnd, spanDays));
  }

  const dayCount = Math.max(1, differenceInCalendarDays(end, start) + 1);

  return {
    currentInterval: { start, end },
    previousInterval: { start: prevStart, end: prevEnd },
    dayCount,
  };
}
