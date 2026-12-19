import { describe, expect, it } from 'vitest';
import { can } from '../permissions/permissions.js';
import { monthsOfYear, planAssignable, planGaps, planInputSchema, planProgress, yearGoalSchema } from './plans.js';

const a = 'a'.repeat(24);
describe('plans', () => {
  it('lists the months of a year, also across a calendar year', () => {
    expect(monthsOfYear('2026-01-01', '2026-12-31')).toHaveLength(12);
    expect(monthsOfYear('2026-07-01', '2027-06-30')).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06']);
    expect(monthsOfYear('2026-01-01', '2040-12-31')).toHaveLength(24);
  });
  it('progress is done over total, never divides by zero', () => {
    expect(planProgress({ done: 3, total: 4 })).toEqual({ done: 3, total: 4, remaining: 1, percent: 75 });
    expect(planProgress({ done: 0, total: 0 })).toEqual({ done: 0, total: 0, remaining: 0, percent: 0 });
  });
  it('gaps are the months still ahead that have no plan', () => {
    expect(planGaps({ months: ['2026-10', '2026-11', '2026-12'], planMonths: ['2026-12'], today: '2026-11-15' })).toEqual(['2026-11']);
  });
  it('plan goals only for this or next month', () => {
    expect(planAssignable('2026-12', '2026-12-19')).toBe(true);
    expect(planAssignable('2027-01', '2026-12-19')).toBe(true);
    expect(planAssignable('2027-02', '2026-12-19')).toBe(false);
    expect(planAssignable('2026-11', '2026-12-19')).toBe(false);
  });
  it('inputs', () => {
    expect(yearGoalSchema.safeParse({ academicYearId: a, title: 'ab' }).success).toBe(false);
    expect(yearGoalSchema.parse({ academicYearId: a, title: ' Open a girls campus ' }).title).toBe('Open a girls campus');
    expect(planInputSchema.safeParse({ academicYearId: a, month: '2026-13', title: 'Plan' }).success).toBe(false);
    expect(planInputSchema.safeParse({ academicYearId: a, month: '2026-12', title: 'December plan' }).success).toBe(true);
  });
  it('permissions: leadership sets plans, VP works them, teachers see none', () => {
    for (const r of ['OWNER', 'ADMIN', 'PRINCIPAL']) expect(can(r, 'plans:set')).toBe(true);
    expect(can('VICE_PRINCIPAL', 'plans:set')).toBe(false);
    for (const r of ['OWNER', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL']) expect(can(r, 'plans:work')).toBe(true);
    for (const r of ['ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS', 'GUARDIAN']) { expect(can(r, 'plans:set')).toBe(false); expect(can(r, 'plans:work')).toBe(false); }
  });
});
