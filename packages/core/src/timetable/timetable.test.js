import { describe, expect, it } from 'vitest';
import { schoolWeekdays, slotGrid, timetableSlotInputSchema } from './timetable.js';

const hex = 'a'.repeat(24);
const base = { sectionId: hex, weekday: 1, period: 2, subjectId: hex };

describe('timetable rules', () => {
  it('school days follow the weekend setting', () => {
    expect(schoolWeekdays([5, 6])).toEqual([0, 1, 2, 3, 4]);
    expect(schoolWeekdays([5])).toEqual([0, 1, 2, 3, 4, 6]);
    expect(schoolWeekdays()).toHaveLength(7);
  });
  it('validates a slot', () => {
    expect(timetableSlotInputSchema.safeParse(base).success).toBe(true);
    expect(timetableSlotInputSchema.safeParse({ ...base, teacherMembershipId: hex }).success).toBe(true);
    for (const bad of [{ weekday: 7 }, { weekday: -1 }, { period: 0 }, { period: 13 }, { period: 1.5 }, { sectionId: 'x' }, { subjectId: { $ne: 1 } }, { teacherMembershipId: 'nope' }]) {
      expect(timetableSlotInputSchema.safeParse({ ...base, ...bad }).success).toBe(false);
    }
  });
  it('indexes slots by weekday and period', () => {
    const g = slotGrid([{ weekday: 1, period: 2, x: 'a' }, { weekday: 3, period: 1, x: 'b' }]);
    expect(g.get('1:2')).toMatchObject({ x: 'a' });
    expect(g.get('2:2')).toBeUndefined();
  });

  it('accepts a joint flag', () => {
    expect(timetableSlotInputSchema.safeParse({ ...base, teacherMembershipId: hex, joint: true }).success).toBe(true);
    expect(timetableSlotInputSchema.safeParse({ ...base, joint: 'yes' }).success).toBe(false);
  });
});
