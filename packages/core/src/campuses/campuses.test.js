import { describe, expect, it } from 'vitest';
import { can } from '../permissions/permissions.js';
import { campusInputSchema, expansionProgress, groupByCampus, milestoneInputSchema, milestoneOverdue, milestoneStatusSchema } from './campuses.js';

const a = 'a'.repeat(24);
describe('campuses', () => {
  it('overdue only when not done and past due', () => {
    expect(milestoneOverdue({ status: 'PLANNED', dueOn: '2026-12-01' }, '2026-12-19')).toBe(true);
    expect(milestoneOverdue({ status: 'DONE', dueOn: '2026-12-01' }, '2026-12-19')).toBe(false);
    expect(milestoneOverdue({ status: 'PLANNED', dueOn: '' }, '2026-12-19')).toBe(false);
    expect(milestoneOverdue({ status: 'PLANNED', dueOn: '2026-12-19' }, '2026-12-19')).toBe(false);
  });
  it('expansion progress counts done, left and late', () => {
    expect(expansionProgress([], '2026-12-19')).toMatchObject({ total: 0, percent: null });
    const r = expansionProgress([{ status: 'DONE', dueOn: '' }, { status: 'PLANNED', dueOn: '2026-01-01' }, { status: 'IN_PROGRESS', dueOn: '2027-01-01' }], '2026-12-19');
    expect(r).toEqual({ total: 3, done: 1, remaining: 2, percent: 33, overdue: 1 });
  });
  it('groups students by campus and keeps the rest so totals add up', () => {
    const g = groupByCampus([{ id: 'c1', name: 'Main' }, { id: 'c2', name: 'Girls' }], [{ id: 's1', campusId: 'c1' }, { id: 's2', campusId: 'c1' }, { id: 's3', campusId: null }, { id: 's4', campusId: 'gone' }], new Map([['s1', 10], ['s2', 5], ['s3', 4], ['s4', 2]]));
    expect(g.campuses).toEqual([{ campusId: 'c1', name: 'Main', sections: 2, students: 15 }, { campusId: 'c2', name: 'Girls', sections: 0, students: 0 }]);
    expect(g.unassigned).toEqual({ sections: 2, students: 6 });
  });
  it('validates input', () => {
    expect(campusInputSchema.safeParse({ name: 'A' }).success).toBe(false);
    expect(milestoneInputSchema.safeParse({ title: 'Open campus', dueOn: '15-01-2027' }).success).toBe(false);
    expect(milestoneInputSchema.parse({ title: 'Open campus' })).toMatchObject({ kind: 'OTHER', campusId: null, dueOn: '' });
    expect(milestoneStatusSchema.safeParse({ milestoneId: a, status: 'NOPE', version: 0 }).success).toBe(false);
  });
  it('only leadership reads, only owner admin principal set', () => {
    expect(can('VICE_PRINCIPAL', 'campuses:read')).toBe(true);
    expect(can('VICE_PRINCIPAL', 'campuses:set')).toBe(false);
    expect(can('TEACHER', 'campuses:read')).toBe(false);
    expect(can('PRINCIPAL', 'campuses:set')).toBe(true);
  });
});
