import { describe, expect, it } from 'vitest';
import { can } from '../permissions/permissions.js';
import { departmentGoalSchema, departmentProgress, goalPercent, goalRemaining, groupByDepartment, progressUpdateSchema } from './departments.js';

const a = 'a'.repeat(24);
describe('departments', () => {
  it('percent and remaining are clamped', () => {
    expect(goalPercent({ current: 30, target: 120 })).toBe(25);
    expect(goalPercent({ current: 150, target: 120 })).toBe(100);
    expect(goalPercent({ current: 0, target: 0 })).toBe(0);
    expect(goalRemaining({ current: 30, target: 120 })).toBe(90);
    expect(goalRemaining({ current: 150, target: 120 })).toBe(0);
  });
  it('department progress averages its goals, null without goals', () => {
    expect(departmentProgress([])).toBeNull();
    expect(departmentProgress([{ current: 50, target: 100 }, { current: 100, target: 100 }])).toBe(75);
  });
  it('groups classes into departments with totals; classes with no department stay visible', () => {
    const levels = [
      { id: 'g1', name: 'Hifz 1', department: 'Hifz', sortOrder: 2 },
      { id: 'g2', name: 'Hifz 2', department: 'Hifz', sortOrder: 1 },
      { id: 'g3', name: 'Class 5', department: 'General', sortOrder: 3 },
      { id: 'g4', name: 'Nursery', sortOrder: 0 },
    ];
    const r = groupByDepartment(levels, { g1: 10, g2: 5, g3: 40 });
    expect(r.departments.map((d) => [d.name, d.total])).toEqual([['General', 40], ['Hifz', 15]]);
    expect(r.departments[1].classes.map((c) => c.name)).toEqual(['Hifz 2', 'Hifz 1']);
    expect(r.unassigned).toEqual([{ gradeLevelId: 'g4', name: 'Nursery', students: 0 }]);
    expect(groupByDepartment(levels, new Map([['g3', 7]])).departments[0].total).toBe(7);
  });
  it('inputs', () => {
    expect(departmentGoalSchema.safeParse({ academicYearId: a, department: 'Hifz', title: 'Complete Para 30', target: 0 }).success).toBe(false);
    expect(departmentGoalSchema.safeParse({ academicYearId: a, department: 'Hifz', title: 'Complete Para 30', target: 25, unit: 'students' }).success).toBe(true);
    expect(progressUpdateSchema.safeParse({ goalId: a, value: -1, version: 0 }).success).toBe(false);
    expect(progressUpdateSchema.safeParse({ goalId: a, value: 12.5, version: 0 }).success).toBe(true);
  });
  it('who: leadership and coordinators read and update, founders set goals, teachers none', () => {
    for (const r of ['OWNER', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']) { expect(can(r, 'departments:read')).toBe(true); expect(can(r, 'departments:update')).toBe(true); }
    for (const r of ['OWNER', 'ADMIN', 'PRINCIPAL']) expect(can(r, 'departments:set')).toBe(true);
    for (const r of ['VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS', 'GUARDIAN']) expect(can(r, 'departments:set')).toBe(false);
    for (const r of ['TEACHER', 'ACCOUNTS', 'GUARDIAN', 'STUDENT']) { expect(can(r, 'departments:read')).toBe(false); expect(can(r, 'departments:update')).toBe(false); }
  });
});
