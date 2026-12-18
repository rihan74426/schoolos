import { describe, expect, it } from 'vitest';
import { dutyClash, dutyInputSchema, dutySlots } from './invigilation.js';

const a = 'a'.repeat(24);
describe('invigilation', () => {
  it('slots are distinct, timed only, sorted', () => {
    expect(dutySlots([
      { date: '2026-12-02', startTime: '10:00', endTime: '12:00' },
      { date: '2026-12-01', startTime: '10:00', endTime: '12:00' },
      { date: '2026-12-01', startTime: '10:00', endTime: '12:00' },
      { date: '2026-12-03' },
    ])).toEqual([{ date: '2026-12-01', startTime: '10:00', endTime: '12:00' }, { date: '2026-12-02', startTime: '10:00', endTime: '12:00' }]);
  });
  it('clash only for the same person, same date, overlapping time', () => {
    const e = [{ membershipId: 'm1', date: '2026-12-01', startTime: '10:00', endTime: '12:00' }];
    expect(dutyClash(e, { membershipId: 'm1', date: '2026-12-01', startTime: '11:00', endTime: '13:00' })).not.toBeNull();
    expect(dutyClash(e, { membershipId: 'm1', date: '2026-12-01', startTime: '12:00', endTime: '14:00' })).toBeNull();
    expect(dutyClash(e, { membershipId: 'm2', date: '2026-12-01', startTime: '11:00', endTime: '13:00' })).toBeNull();
    expect(dutyClash(e, { membershipId: 'm1', date: '2026-12-02', startTime: '11:00', endTime: '13:00' })).toBeNull();
  });
  it('input needs ids and an end after the start', () => {
    const ok = { examId: a, roomId: a, membershipId: a, date: '2026-12-01', startTime: '10:00', endTime: '12:00' };
    expect(dutyInputSchema.safeParse(ok).success).toBe(true);
    expect(dutyInputSchema.safeParse({ ...ok, endTime: '09:00' }).success).toBe(false);
    expect(dutyInputSchema.safeParse({ ...ok, roomId: 'x' }).success).toBe(false);
  });
});
