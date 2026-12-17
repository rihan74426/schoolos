import { describe, expect, it } from 'vitest';
import { overlaps, paperScheduleSchema, scheduleConflicts } from './exam-schedule.js';

const id = 'a'.repeat(24);

describe('paper schedule', () => {
  it('needs a real date, valid times and an end after the start', () => {
    expect(paperScheduleSchema.safeParse({ assessmentId: id, date: '2026-12-31', startTime: '10:00', endTime: '12:00' }).success).toBe(true);
    expect(paperScheduleSchema.safeParse({ assessmentId: id, date: '2026-02-30', startTime: '10:00', endTime: '12:00' }).success).toBe(false);
    expect(paperScheduleSchema.safeParse({ assessmentId: id, date: '2026-12-31', startTime: '12:00', endTime: '10:00' }).success).toBe(false);
    expect(paperScheduleSchema.safeParse({ assessmentId: id, date: '2026-12-31', startTime: '10:00', endTime: '10:00' }).success).toBe(false);
    expect(paperScheduleSchema.safeParse({ assessmentId: id, date: '2026-12-31', startTime: '25:00', endTime: '26:00' }).success).toBe(false);
    expect(paperScheduleSchema.safeParse({ assessmentId: 'nope', date: '2026-12-31', startTime: '10:00', endTime: '12:00' }).success).toBe(false);
  });
});

describe('overlap', () => {
  it('touching ends do not overlap; real overlap does', () => {
    expect(overlaps({ startTime: '10:00', endTime: '11:00' }, { startTime: '11:00', endTime: '12:00' })).toBe(false);
    expect(overlaps({ startTime: '10:00', endTime: '11:30' }, { startTime: '11:00', endTime: '12:00' })).toBe(true);
    expect(overlaps({ startTime: '09:00', endTime: '13:00' }, { startTime: '10:00', endTime: '11:00' })).toBe(true);
  });
  it('finds clashes only on the same date and ignores unscheduled papers', () => {
    const p = [
      { id: '1', date: '2026-12-01', startTime: '10:00', endTime: '12:00' },
      { id: '2', date: '2026-12-01', startTime: '11:00', endTime: '13:00' },
      { id: '3', date: '2026-12-02', startTime: '11:00', endTime: '13:00' },
      { id: '4', date: '2026-12-01' },
    ];
    expect(scheduleConflicts(p)).toEqual([['1', '2']]);
  });
});
