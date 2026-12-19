import { describe, expect, it } from 'vitest';
import { can } from '../permissions/permissions.js';
import { canAssignTo, goalInputSchema, inPeriod, monthKey, nextMonthKey, periodKeyOf, planPrompt, sameWeekLastYear, titleKey, weekEnd, weekStart, weekdayIndex } from './goals.js';

describe('week runs Saturday to Friday', () => {
  it('finds the Saturday that starts any day', () => {
    expect(weekdayIndex('2026-12-19')).toBe(6); // Saturday
    expect(weekStart('2026-12-19')).toBe('2026-12-19');
    expect(weekStart('2026-12-20')).toBe('2026-12-19'); // Sunday
    expect(weekStart('2026-12-25')).toBe('2026-12-19'); // Friday
    expect(weekStart('2026-12-26')).toBe('2026-12-26');
    expect(weekEnd('2026-12-22')).toBe('2026-12-25');
    expect(weekStart('2027-01-01')).toBe('2026-12-26'); // across the new year
  });
  it('same week last year is 52 weeks back, still a Saturday', () => {
    expect(sameWeekLastYear('2026-12-21')).toBe('2025-12-20');
    expect(weekdayIndex(sameWeekLastYear('2026-12-21'))).toBe(6);
  });
  it('periods and months', () => {
    expect(periodKeyOf('WEEK', '2026-12-23')).toBe('2026-12-19');
    expect(periodKeyOf('MONTH', '2026-12-23')).toBe('2026-12');
    expect(monthKey('2026-12-31')).toBe('2026-12');
    expect(nextMonthKey('2026-12-19')).toBe('2027-01');
    expect(inPeriod('WEEK', '2026-12-19', '2026-12-25')).toBe(true);
    expect(inPeriod('WEEK', '2026-12-19', '2026-12-26')).toBe(false);
    expect(inPeriod('MONTH', '2026-12', '2026-12-31')).toBe(true);
    expect(inPeriod('MONTH', '2026-12', '2027-01-01')).toBe(false);
  });
});

describe('prompt', () => {
  it('asks on Saturday, reminds Sunday to Thursday, quiet on Friday or once goals exist', () => {
    expect(planPrompt({ today: '2026-12-19', hasWeekGoals: false })).toBe('ASK');
    expect(planPrompt({ today: '2026-12-21', hasWeekGoals: false })).toBe('REMIND');
    expect(planPrompt({ today: '2026-12-24', hasWeekGoals: false })).toBe('REMIND');
    expect(planPrompt({ today: '2026-12-25', hasWeekGoals: false })).toBeNull();
    expect(planPrompt({ today: '2026-12-19', hasWeekGoals: true })).toBeNull();
  });
});

describe('who sets goals for whom', () => {
  it('owner, admin, principal assign downwards only', () => {
    expect(canAssignTo('OWNER', 'PRINCIPAL')).toBe(true);
    expect(canAssignTo('PRINCIPAL', 'TEACHER')).toBe(true);
    expect(canAssignTo('PRINCIPAL', 'PRINCIPAL')).toBe(false);
    expect(canAssignTo('PRINCIPAL', 'OWNER')).toBe(false);
    expect(canAssignTo('TEACHER', 'ACCOUNTS')).toBe(false);
    expect(canAssignTo('VICE_PRINCIPAL', 'TEACHER')).toBe(false);
  });
  it('every staff role has own goals; guardians and students none', () => {
    for (const r of ['OWNER', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS']) expect(can(r, 'goals:own')).toBe(true);
    for (const r of ['GUARDIAN', 'STUDENT']) expect(can(r, 'goals:own')).toBe(false);
  });
});

describe('input', () => {
  const ok = { period: 'WEEK', title: 'Finish the routine', periodKey: '2026-12-19', plannedDay: '2026-12-22' };
  it('needs a title, a Saturday week key, real dates', () => {
    expect(goalInputSchema.safeParse(ok).success).toBe(true);
    expect(goalInputSchema.safeParse({ ...ok, title: 'ab' }).success).toBe(false);
    expect(goalInputSchema.safeParse({ ...ok, periodKey: '2026-12-20' }).success).toBe(false);
    expect(goalInputSchema.safeParse({ ...ok, plannedDay: '2026-02-30' }).success).toBe(false);
    expect(goalInputSchema.safeParse({ period: 'MONTH', title: 'Collect fees', periodKey: '2026-13' }).success).toBe(false);
    expect(goalInputSchema.safeParse({ ...ok, forRole: 'TEACHER', forMembershipIds: ['a'.repeat(24)] }).success).toBe(false);
    expect(goalInputSchema.safeParse({ ...ok, forRole: 'GUARDIAN' }).success).toBe(false);
  });
  it('title key ignores case and spacing', () => { expect(titleKey('  Finish   THE routine ')).toBe('finish the routine'); });
});
