/**
 * Timezone-safe local date helpers (YYYY-MM-DD) for DVLA Fleet Management.
 */

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function toLocalDateISO(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayISO(): string {
  return toLocalDateISO(new Date());
}

export function nowLocalDateTimeISO(): string {
  const now = new Date();
  return `${toLocalDateISO(now)}T${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

export function parseLocalDate(isoDate?: string | null): Date | null {
  if (!isoDate) return null;
  const cleaned = String(isoDate).trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleaned);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day);
  if (
    Number.isNaN(d.getTime()) ||
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

export function addYearsISO(baseISO: string, years: number): string {
  const parsed = parseLocalDate(baseISO) ?? new Date();
  const targetYear = parsed.getFullYear() + years;
  const month = parsed.getMonth();
  const day = parsed.getDate();
  const candidate = new Date(targetYear, month, day);
  // Handle Feb 29 -> Feb 28 on non-leap target year
  if (candidate.getMonth() !== month) {
    return toLocalDateISO(new Date(targetYear, month + 1, 0));
  }
  return toLocalDateISO(candidate);
}

export function addDaysISO(baseISO: string, days: number): string {
  const parsed = parseLocalDate(baseISO) ?? new Date();
  const next = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate() + days);
  return toLocalDateISO(next);
}

/**
 * Signed integer day difference: toISO - fromISO.
 * Positive if toISO is after fromISO; negative if before.
 */
export function daysBetween(fromISO: string, toISO: string): number {
  const from = parseLocalDate(fromISO);
  const to = parseLocalDate(toISO);
  if (!from || !to) return 0;
  const utcFrom = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const utcTo = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((utcTo - utcFrom) / 86_400_000);
}

/**
 * Signed integer days from local today to isoDate.
 * Negative = already expired / in the past.
 * 0 = today.
 * Positive = upcoming days remaining.
 */
export function daysFromToday(isoDate?: string | null): number {
  if (!isoDate) return 0;
  return daysBetween(todayISO(), isoDate);
}

export function formatDisplayDate(isoDate?: string | null): string {
  const parsed = parseLocalDate(isoDate) ?? new Date();
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function normalizeISODate(value: unknown, fallback = ''): string {
  if (!value) return fallback;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    return toLocalDateISO(value);
  }
  const str = String(value).trim();
  if (!str) return fallback;
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(str);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return toLocalDateISO(parsed);
}
