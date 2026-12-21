import { describe, expect, it } from 'vitest';
import { effectiveRoomId, roomClashes, schoolWeekdays, slotGrid, timetableSlotInputSchema } from './timetable.js';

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

describe('room clashes', () => {
  const home = new Map([['s1', 'r1'], ['s2', 'r1']]);
  const slot = (sectionId, over = {}) => ({ sectionId, weekday: 1, period: 2, subjectId: 'm', ...over });
  it('finds two sections in one room at the same time, own room or home room', () => {
    expect(roomClashes([slot('s1'), slot('s2')], home)).toEqual([{ roomId: 'r1', weekday: 1, period: 2, sectionIds: ['s1', 's2'] }]);
    expect(roomClashes([slot('s1'), slot('s2', { roomId: 'r9' })], home)).toEqual([]);
    expect(roomClashes([slot('s1', { roomId: 'r9' }), slot('s2', { roomId: 'r9' })], home)).toHaveLength(1);
  });
  it('allows joint classes and other periods; ignores periods with no room', () => {
    expect(roomClashes([slot('s1', { joint: true }), slot('s2', { joint: true })], home)).toEqual([]);
    expect(roomClashes([slot('s1'), slot('s2', { period: 3 })], home)).toEqual([]);
    expect(roomClashes([slot('s1'), slot('s2')], new Map())).toEqual([]);
  });
  it('effective room prefers the period room', () => {
    expect(effectiveRoomId({ sectionId: 's1', roomId: 'r5' }, home)).toBe('r5');
    expect(effectiveRoomId({ sectionId: 's1' }, home)).toBe('r1');
    expect(effectiveRoomId({ sectionId: 'zz' }, home)).toBeNull();
  });
});
