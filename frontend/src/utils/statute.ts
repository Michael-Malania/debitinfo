const MS_PER_DAY = 86_400_000;
export const STATUTE_YEARS = 3;
export const RISK_ZONE_MAX_DAYS = 180;

export type StatuteUrgencyLevel = 'CRITICAL' | 'HIGH' | 'WARNING';

export interface StatuteEvaluation {
  originationDateStr: string;
  originationTimestamp: number;
  statuteExpiredAtStr: string;
  statuteExpiredTimestamp: number;
  daysRemaining: number;
  elapsedDays: number;
  isExpired: boolean;
  isInRiskZone: boolean;
  urgencyLevel: StatuteUrgencyLevel;
}

interface CalendarParts {
  year: number;
  month: number; // 0-indexed (0..11)
  day: number;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function parseCalendarDateParts(value?: string | Date | null): CalendarParts | null {
  if (!value) return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return {
      year: value.getUTCFullYear(),
      month: value.getUTCMonth(),
      day: value.getUTCDate(),
    };
  }

  const trimmed = String(value).trim();
  if (!trimmed) return null;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (year >= 1900 && month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    year: parsed.getUTCFullYear(),
    month: parsed.getUTCMonth(),
    day: parsed.getUTCDate(),
  };
}

function partsToUtcMs(parts: CalendarParts): number {
  return Date.UTC(parts.year, parts.month, parts.day);
}

function addCalendarYears(parts: CalendarParts, deltaYears: number): CalendarParts {
  const targetYear = parts.year + deltaYears;
  const targetDay =
    parts.month === 1 && parts.day === 29 && !isLeapYear(targetYear) ? 28 : parts.day;
  return { year: targetYear, month: parts.month, day: targetDay };
}

function utcMsToParts(utcMs: number): CalendarParts {
  const d = new Date(utcMs);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
  };
}

export function formatUtcIsoDate(utcMs: number): string {
  const d = new Date(utcMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** Formats any valid ISO/Date string as DD.MM.YYYY for Georgian UI display. */
export function formatDateDdMmYyyy(value?: string | Date | null): string {
  const parts = parseCalendarDateParts(value);
  if (!parts) return '—';
  const dd = String(parts.day).padStart(2, '0');
  const mm = String(parts.month + 1).padStart(2, '0');
  return `${dd}.${mm}.${parts.year}`;
}

export type StatuteDisplayTone = 'EXPIRED' | 'WARNING' | 'NORMAL';
export type StatuteFilterOption = 'ALL' | 'WARNING' | 'EXPIRED' | 'ATTENTION' | 'NORMAL';

export interface StatuteToneCounts {
  total: number;
  warning: number;
  expired: number;
  normal: number;
}

/** Classifies 3-year statute state into EXPIRED (red), <=90d WARNING (yellow), or NORMAL. */
export function getStatuteHighlightState(
  debtOriginationDate?: string | Date | null,
  fallbackOverdueDays?: number | null,
  referenceTodayMs?: number | null,
): {
  tone: StatuteDisplayTone;
  statute: StatuteEvaluation | null;
  tooltip: string | undefined;
} {
  if (typeof referenceTodayMs !== 'number') {
    return { tone: 'NORMAL', statute: null, tooltip: undefined };
  }
  const statute = evaluateDebtStatute(
    debtOriginationDate,
    fallbackOverdueDays,
    null,
    referenceTodayMs,
  );
  if (!statute) {
    return { tone: 'NORMAL', statute: null, tooltip: undefined };
  }
  if (statute.isExpired) {
    return {
      tone: 'EXPIRED',
      statute,
      tooltip: 'ხანდაზმული სესხი',
    };
  }
  if (statute.daysRemaining <= 90) {
    const expiryLabel = formatDateDdMmYyyy(statute.statuteExpiredAtStr);
    return {
      tone: 'WARNING',
      statute,
      tooltip: `ხანდაზმულობამდე დარჩა ${statute.daysRemaining} დღე (ვადა: ${expiryLabel})`,
    };
  }
  return { tone: 'NORMAL', statute, tooltip: undefined };
}

/** Returns true if a claim matches the selected statute filter option. */
export function matchesStatuteFilter(
  filter: StatuteFilterOption,
  debtOriginationDate?: string | Date | null,
  fallbackOverdueDays?: number | null,
  referenceTodayMs?: number | null,
): boolean {
  if (filter === 'ALL') return true;
  const { tone } = getStatuteHighlightState(
    debtOriginationDate,
    fallbackOverdueDays,
    referenceTodayMs,
  );
  if (filter === 'WARNING') return tone === 'WARNING';
  if (filter === 'EXPIRED') return tone === 'EXPIRED';
  if (filter === 'ATTENTION') return tone === 'WARNING' || tone === 'EXPIRED';
  return tone === 'NORMAL';
}

/** Counts claims across WARNING (<=90d), EXPIRED, and NORMAL statute buckets. */
export function countStatuteTones<T>(
  items: T[],
  getDates: (item: T) => {
    debtOriginationDate?: string | Date | null;
    daysOverdue?: number | null;
  },
  referenceTodayMs?: number | null,
): StatuteToneCounts {
  let warning = 0;
  let expired = 0;
  let normal = 0;
  for (const item of items) {
    const { debtOriginationDate, daysOverdue } = getDates(item);
    const { tone } = getStatuteHighlightState(
      debtOriginationDate,
      daysOverdue,
      referenceTodayMs,
    );
    if (tone === 'EXPIRED') expired++;
    else if (tone === 'WARNING') warning++;
    else normal++;
  }
  return { total: items.length, warning, expired, normal };
}

export function getTodayUtcMidnight(): number {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Evaluates the 3-year statute of limitations anchored on debtOriginationDate.
 * Falls back to explicit statuteExpiredAt - 3y or today - overdueDays only when
 * origination date is absent on legacy rows.
 */
export function evaluateDebtStatute(
  debtOriginationDate?: string | Date | null,
  fallbackOverdueDays?: number | null,
  explicitStatuteExpiredAt?: string | Date | null,
  referenceTodayMs?: number,
): StatuteEvaluation | null {
  const todayMs =
    typeof referenceTodayMs === 'number' ? referenceTodayMs : getTodayUtcMidnight();
  let origParts = parseCalendarDateParts(debtOriginationDate);
  const explicitExpParts = parseCalendarDateParts(explicitStatuteExpiredAt);

  if (!origParts && explicitExpParts) {
    origParts = addCalendarYears(explicitExpParts, -STATUTE_YEARS);
  }

  const overdue = Number(fallbackOverdueDays || 0);
  if (!origParts && overdue > 0) {
    origParts = utcMsToParts(todayMs - Math.floor(overdue) * MS_PER_DAY);
  }

  if (!origParts) {
    return null;
  }

  const origMs = partsToUtcMs(origParts);
  const expiryParts = addCalendarYears(origParts, STATUTE_YEARS);
  const expiryMs = partsToUtcMs(expiryParts);

  const daysRemaining = Math.round((expiryMs - todayMs) / MS_PER_DAY);
  const elapsedDays = Math.max(0, Math.round((todayMs - origMs) / MS_PER_DAY));
  const isExpired = daysRemaining <= 0;
  const isInRiskZone = daysRemaining > 0 && daysRemaining <= RISK_ZONE_MAX_DAYS;
  const urgencyLevel: StatuteUrgencyLevel =
    daysRemaining < 30 ? 'CRITICAL' : daysRemaining <= 90 ? 'HIGH' : 'WARNING';

  return {
    originationDateStr: formatUtcIsoDate(origMs),
    originationTimestamp: origMs,
    statuteExpiredAtStr: formatUtcIsoDate(expiryMs),
    statuteExpiredTimestamp: expiryMs,
    daysRemaining,
    elapsedDays,
    isExpired,
    isInRiskZone,
    urgencyLevel,
  };
}

/** Returns an origination date YYYY-MM-DD whose 3-year expiry lands today + offsetDays. */
export function buildOriginationDateForRemainingDays(
  daysRemainingFrom3Years: number,
  referenceTodayMs?: number,
): string {
  const todayMs =
    typeof referenceTodayMs === 'number' ? referenceTodayMs : getTodayUtcMidnight();
  const expiryMs = todayMs + Math.round(daysRemainingFrom3Years) * MS_PER_DAY;
  const origParts = addCalendarYears(utcMsToParts(expiryMs), -STATUTE_YEARS);
  return formatUtcIsoDate(partsToUtcMs(origParts));
}
