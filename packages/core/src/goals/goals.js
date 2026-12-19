import { z } from 'zod';
import { can } from '../permissions/permissions.js';
import { ROLE_RANK } from '../roles/preview.js';

// Goals are a person's own plan for a week or a month. A week runs Saturday to Friday (school week in Bangladesh).
export const GOAL_PERIODS = ['WEEK', 'MONTH'];
export const GOAL_ROLES = ['OWNER', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'];

const toDate = (day) => new Date(`${day}T00:00:00Z`);
const fmt = (d) => d.toISOString().slice(0, 10);
export const goalAddDays = (day, n) => { const d = toDate(day); d.setUTCDate(d.getUTCDate() + n); return fmt(d); };
/** 0 = Sunday ... 6 = Saturday. */
export const weekdayIndex = (day) => toDate(day).getUTCDay();
/** The Saturday on or before this day: the key of its week. */
export const weekStart = (day) => goalAddDays(day, -((weekdayIndex(day) + 1) % 7));
export const weekEnd = (day) => goalAddDays(weekStart(day), 6);
export const monthKey = (day) => day.slice(0, 7);
export const nextMonthKey = (day) => { const d = toDate(`${monthKey(day)}-01`); d.setUTCMonth(d.getUTCMonth() + 1); return fmt(d).slice(0, 7); };
/** Same Saturday-to-Friday week one year (52 weeks) earlier, so it is the same weekday and almost the same date. */
export const sameWeekLastYear = (day) => goalAddDays(weekStart(day), -364);

export const periodKeyOf = (period, day) => (period === 'WEEK' ? weekStart(day) : monthKey(day));

const isRealDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && fmt(toDate(v)) === v;
const isKey = (period, key) => (period === 'WEEK' ? isRealDay(key) && weekdayIndex(key) === 6 : /^\d{4}-(0[1-9]|1[0-2])$/.test(key));
/** Is `day` inside the period that `key` names? */
export const inPeriod = (period, key, day) => (period === 'WEEK' ? day >= key && day <= goalAddDays(key, 6) : day.slice(0, 7) === key);

/**
 * A reminder, not a rule. On Saturday, when the new week starts, everyone is asked once to set their goals.
 * From Sunday to Thursday a gentler reminder stays until some are set. Friday is a day off.
 */
export function planPrompt({ today, hasWeekGoals }) {
  if (hasWeekGoals) return null;
  const d = weekdayIndex(today);
  if (d === 6) return 'ASK';
  if (d >= 0 && d <= 4) return 'REMIND';
  return null;
}

/** Leaders set goals for people of strictly lower rank (and always for themselves). */
export const canAssignTo = (role, targetRole) => can(role, 'goals:assign') && (ROLE_RANK[targetRole] ?? 99) < (ROLE_RANK[role] ?? 0);

const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
export const goalInputSchema = z.object({
  period: z.enum(GOAL_PERIODS),
  periodKey: z.string().optional(),
  title: z.string().trim().min(3, 'Give the goal a short title').max(140),
  plannedDay: z.string().optional(),
  forMembershipIds: z.array(id).max(200).optional(),
  forRole: z.enum(GOAL_ROLES).optional(),
}).superRefine((v, ctx) => {
  if (v.periodKey !== undefined && !isKey(v.period, v.periodKey)) ctx.addIssue({ code: 'custom', path: ['periodKey'], message: v.period === 'WEEK' ? 'A week starts on a Saturday' : 'Use a month like 2026-12' });
  if (v.plannedDay !== undefined && !isRealDay(v.plannedDay)) ctx.addIssue({ code: 'custom', path: ['plannedDay'], message: 'Use a real date' });
  if (v.forRole && v.forMembershipIds?.length) ctx.addIssue({ code: 'custom', path: ['forRole'], message: 'Choose a role or people, not both' });
});

/** The title as a dedupe key: the same goal cannot be added twice to one person's period. */
export const titleKey = (title) => title.trim().toLowerCase().replace(/\s+/g, ' ');
