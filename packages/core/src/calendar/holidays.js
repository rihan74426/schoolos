import { z } from 'zod';

// Dated school closures (Eid, exam breaks, floods). Weekly closed days stay in policy.calendar.weekendDays.
// Days are YYYY-MM-DD school days (Asia/Dhaka); a holiday covers every day from `from` to `to`, both included.

export const HOLIDAY_MAX_DAYS = 60;

const real = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** Whole days since 1970-01-01 (a Thursday). */
export const dayNumber = (date) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);

export const holidayInputSchema = z
  .object({
    title: z.string().trim().min(2, 'Give the holiday a name').max(80, 'Keep the name under 80 characters'),
    from: z.string().refine(real, 'Pick a real start date'),
    to: z.string().refine(real, 'Pick a real end date'),
  })
  .refine((h) => h.to >= h.from, { message: 'The end date is before the start date', path: ['to'] })
  .refine((h) => !real(h.from) || !real(h.to) || dayNumber(h.to) - dayNumber(h.from) < HOLIDAY_MAX_DAYS, { message: `A holiday can last at most ${HOLIDAY_MAX_DAYS} days`, path: ['to'] });

/** Sorted ranges as day numbers, overlapping or touching ranges joined, so a day is never counted twice. */
export function mergeHolidays(holidays) {
  const days = holidays
    .filter((h) => real(h.from) && real(h.to) && h.to >= h.from)
    .map((h) => [dayNumber(h.from), dayNumber(h.to)])
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [a, b] of days) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export const isHoliday = (date, holidays) => holidays.some((h) => date >= h.from && date <= h.to);

/** Closed for the weekly rule (0 = Sunday ... 6 = Saturday) or because of a dated holiday. */
export const isClosedDay = (date, weekendDays = [], holidays = []) => weekendDays.includes(new Date(`${date}T00:00:00Z`).getUTCDay()) || isHoliday(date, holidays);

/** Why a day is closed: a dated holiday wins (it has a title), then the weekly rule. `null` for an open day. */
export function closedReason(date, weekendDays = [], holidays = []) {
  const h = holidays.find((x) => date >= x.from && date <= x.to);
  if (h) return { kind: 'HOLIDAY', title: h.title ?? '' };
  return weekendDays.includes(new Date(`${date}T00:00:00Z`).getUTCDay()) ? { kind: 'WEEKEND', title: '' } : null;
}

/** How many holiday days up to and including `day` (days since epoch) fall on a normally open weekday. */
export function holidayDaysUntil(day, weekendDays = [], holidays = []) {
  let n = 0;
  for (const [a, b] of mergeHolidays(holidays)) {
    for (let d = a; d <= Math.min(b, day); d++) if (!weekendDays.includes((d + 4) % 7)) n++;
  }
  return n;
}

const SEARCH_DAYS = 400; // a school is never closed for longer; the loops below stop here

const toDate = (n) => new Date(n * 86400000).toISOString().slice(0, 10);

/**
 * A school calendar for fee rules: weekly closed days plus dated holidays, with O(1) lookups.
 * `holidays` are `{ from, to }` ranges (YYYY-MM-DD).
 */
export function makeCalendar(weekendDays = [], holidays = []) {
  const closedNumbers = new Set();
  for (const h of holidays) {
    const from = dayNumber(h.from);
    const to = Math.min(dayNumber(h.to), from + HOLIDAY_MAX_DAYS);
    for (let n = from; n <= to; n += 1) closedNumbers.add(n);
  }
  const weekly = new Set(weekendDays);
  const isClosed = (date) => {
    const n = dayNumber(date);
    return closedNumbers.has(n) || weekly.has(new Date(n * 86400000).getUTCDay());
  };
  return { isClosed };
}

/** The due date a fee really has: the first open day on or after the written one. */
export function effectiveDueDate(dueDate, calendar) {
  let n = dayNumber(dueDate);
  for (let i = 0; i < SEARCH_DAYS && calendar.isClosed(toDate(n)); i += 1) n += 1;
  return toDate(n);
}

/** Late days for a fee: open days after the effective due date, up to and including `asOf`. Closed days add none. */
export function lateOpenDays(dueDate, asOf, calendar) {
  const end = dayNumber(asOf);
  const start = dayNumber(effectiveDueDate(dueDate, calendar));
  let count = 0;
  for (let n = start + 1; n <= end && n - start <= SEARCH_DAYS; n += 1) if (!calendar.isClosed(toDate(n))) count += 1;
  return count;
}

/**
 * Written due dates strictly before the returned day are overdue today (their effective due date is before today).
 * Normally that is `today`; when the days just before today are closed, the invoices due in that closed run are not overdue yet.
 */
export function overdueCutoff(today, calendar) {
  let n = dayNumber(today) - 1;
  let start = dayNumber(today);
  for (let i = 0; i < SEARCH_DAYS && calendar.isClosed(toDate(n)); i += 1) { start = n; n -= 1; }
  return toDate(start);
}
