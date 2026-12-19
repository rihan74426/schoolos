import { z } from 'zod';

const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use a month like 2026-12');

export const YEAR_GOAL_STATUSES = ['OPEN', 'ACHIEVED'];
export const PLAN_STATUSES = ['DRAFT', 'ON_BOARD', 'CLOSED'];

export const yearGoalSchema = z.object({
  academicYearId: id,
  title: z.string().trim().min(3, 'Give the goal a short title').max(140),
  description: z.string().trim().max(1000).optional().default(''),
});

export const planInputSchema = z.object({
  academicYearId: id,
  month,
  title: z.string().trim().min(3, 'Give the plan a short title').max(140),
  summary: z.string().trim().max(2000).optional().default(''),
  yearGoalId: id.optional(),
});

/** The calendar months an academic year covers, first to last (at most 24). */
export function monthsOfYear(startsOn, endsOn) {
  const out = [];
  let y = Number(startsOn.slice(0, 4));
  let m = Number(startsOn.slice(5, 7));
  const last = endsOn.slice(0, 7);
  while (out.length < 24) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > last) break;
    out.push(key);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/** done / total as a whole percent, and what is left. No goals yet = 0 percent, nothing measured. */
export function planProgress({ done, total }) {
  return { done, total, remaining: Math.max(total - done, 0), percent: total ? Math.round((done / total) * 100) : 0 };
}

/** Months of the year that still need a plan: every month that is not already over and has none. */
export function planGaps({ months, planMonths, today }) {
  const have = new Set(planMonths);
  const now = today.slice(0, 7);
  return months.filter((m) => m >= now && !have.has(m));
}

/** A plan's goals can be handed to people only in the current or the next month, the same window as personal goals. */
export function planAssignable(planMonth, today) {
  const now = today.slice(0, 7);
  const d = new Date(`${now}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return planMonth === now || planMonth === d.toISOString().slice(0, 7);
}
