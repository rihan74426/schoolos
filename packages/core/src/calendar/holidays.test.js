import { describe, expect, it } from 'vitest';
import { effectiveDueDate, lateOpenDays, makeCalendar, overdueCutoff, closedReason, dayNumber, holidayDaysUntil, holidayInputSchema, isClosedDay, isHoliday, mergeHolidays } from './holidays.js';

describe('holiday input', () => {
  it('accepts a real range and trims the name', () => {
    expect(holidayInputSchema.parse({ title: '  Eid-ul-Fitr ', from: '2027-03-09', to: '2027-03-14' })).toEqual({ title: 'Eid-ul-Fitr', from: '2027-03-09', to: '2027-03-14' });
    expect(holidayInputSchema.safeParse({ title: 'One day', from: '2027-02-21', to: '2027-02-21' }).success).toBe(true);
  });
  it('rejects bad names, dates, order and very long spans', () => {
    for (const bad of [
      { title: 'x', from: '2027-03-09', to: '2027-03-10' },
      { title: 'Eid', from: '2027-02-30', to: '2027-03-10' },
      { title: 'Eid', from: '2027-03-10', to: '2027-03-09' },
      { title: 'Eid', from: '2027-01-01', to: '2027-03-02' },
      { title: 'Eid', from: '2027-03-09' },
    ]) expect(holidayInputSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(holidayInputSchema.safeParse({ title: 'Long break', from: '2027-01-01', to: '2027-03-01' }).success).toBe(true); // 60 days
  });
});

describe('closed days', () => {
  const eid = [{ from: '2027-03-09', to: '2027-03-11' }];
  it('a day inside a range, both ends included, is a holiday', () => {
    for (const d of ['2027-03-09', '2027-03-10', '2027-03-11']) expect(isHoliday(d, eid)).toBe(true);
    for (const d of ['2027-03-08', '2027-03-12']) expect(isHoliday(d, eid)).toBe(false);
  });
  it('combines the weekly rule and holidays', () => {
    expect(isClosedDay('2027-03-12', [5, 6], eid)).toBe(true); // Friday
    expect(isClosedDay('2027-03-10', [5, 6], eid)).toBe(true); // Wednesday, holiday
    expect(isClosedDay('2027-03-08', [5, 6], eid)).toBe(false); // Monday
    expect(isClosedDay('2027-03-08')).toBe(false);
  });
  it('merges overlapping and touching ranges so no day is counted twice', () => {
    const merged = mergeHolidays([{ from: '2027-03-12', to: '2027-03-14' }, { from: '2027-03-09', to: '2027-03-13' }, { from: '2027-03-15', to: '2027-03-15' }, { from: '2027-04-01', to: '2027-04-01' }]);
    expect(merged).toEqual([[dayNumber('2027-03-09'), dayNumber('2027-03-15')], [dayNumber('2027-04-01'), dayNumber('2027-04-01')]]);
    expect(mergeHolidays([{ from: 'bad', to: '2027-03-01' }])).toEqual([]);
  });
  it('counts only holiday days that fall on an open weekday, up to the given day', () => {
    // 2027-03-09 Tue .. 2027-03-15 Mon, weekend Fri+Sat: open days are Tue Wed Thu Sun Mon = 5
    const week = [{ from: '2027-03-09', to: '2027-03-15' }];
    expect(holidayDaysUntil(dayNumber('2027-03-31'), [5, 6], week)).toBe(5);
    expect(holidayDaysUntil(dayNumber('2027-03-10'), [5, 6], week)).toBe(2);
    expect(holidayDaysUntil(dayNumber('2027-03-08'), [5, 6], week)).toBe(0);
    expect(holidayDaysUntil(dayNumber('2027-03-31'), [5, 6], [...week, { from: '2027-03-12', to: '2027-03-20' }])).toBe(holidayDaysUntil(dayNumber('2027-03-31'), [5, 6], [{ from: '2027-03-09', to: '2027-03-20' }]));
    expect(holidayDaysUntil(dayNumber('2027-03-31'), [5, 6], [])).toBe(0);
  });
});

describe('closed reason', () => {
  const hs = [{ title: 'Eid', from: '2027-03-09', to: '2027-03-14' }];
  it('names the holiday first, then the weekly rule, else null', () => {
    expect(closedReason('2027-03-10', [5, 6], hs)).toEqual({ kind: 'HOLIDAY', title: 'Eid' });
    expect(closedReason('2027-03-12', [5, 6], hs)).toEqual({ kind: 'HOLIDAY', title: 'Eid' });
    expect(closedReason('2027-03-19', [5, 6], hs)).toEqual({ kind: 'WEEKEND', title: '' });
    expect(closedReason('2027-03-16', [5, 6], hs)).toBeNull();
    expect(closedReason('2027-03-16')).toBeNull();
  });
});

describe('fee calendar', () => {
  const cal = makeCalendar([5, 6], [{ from: '2026-01-11', to: '2026-01-12' }]); // Fri+Sat closed; Sun 11 and Mon 12 January are a holiday
  it('moves a due date on a closed day to the next open day', () => {
    expect(effectiveDueDate('2026-01-01', cal)).toBe('2026-01-01');
    expect(effectiveDueDate('2026-01-02', cal)).toBe('2026-01-04');
    expect(effectiveDueDate('2026-01-09', cal)).toBe('2026-01-13');
  });
  it('counts only open days after the effective due date', () => {
    expect(lateOpenDays('2026-01-01', '2026-01-05', cal)).toBe(2);
    expect(lateOpenDays('2026-01-02', '2026-01-05', cal)).toBe(1);
    expect(lateOpenDays('2026-01-02', '2026-01-04', cal)).toBe(0);
    expect(lateOpenDays('2026-01-09', '2026-01-14', cal)).toBe(1);
    expect(lateOpenDays('2026-01-05', '2026-01-03', cal)).toBe(0);
  });
  it('an empty calendar behaves like plain calendar days', () => {
    const open = makeCalendar();
    expect(effectiveDueDate('2026-01-02', open)).toBe('2026-01-02');
    expect(lateOpenDays('2026-01-02', '2026-01-09', open)).toBe(7);
  });
  it('finds the cutoff for overdue lists', () => {
    expect(overdueCutoff('2026-01-04', cal)).toBe('2026-01-02');
    expect(overdueCutoff('2026-01-05', cal)).toBe('2026-01-05');
    expect(overdueCutoff('2026-01-13', cal)).toBe('2026-01-09');
  });
  it('cutoff agrees with the effective due date for every day of a month', () => {
    for (let d = 1; d <= 28; d += 1) {
      const today = `2026-01-${String(d).padStart(2, '0')}`;
      const cutoff = overdueCutoff(today, cal);
      for (let k = 1; k <= 28; k += 1) {
        const due = `2026-01-${String(k).padStart(2, '0')}`;
        expect(due < cutoff).toBe(effectiveDueDate(due, cal) < today);
      }
    }
  });
});
