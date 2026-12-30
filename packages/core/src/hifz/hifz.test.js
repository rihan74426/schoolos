import { describe, expect, it } from 'vitest';
import { addDays, compressPages, hifzEntryInputSchema, hifzPolicySchema, hifzProgress, manzilPlan, pageKey, sabqiPlan, schoolDayIndex } from './hifz.js';

const hex = 'a'.repeat(24);
const sabaq = (date, para, fromPage, toPage) => ({ date, para, fromPage, toPage });
const base = { studentId: hex, date: '2026-12-01', kind: 'SABAQ', para: 1, fromPage: 1, toPage: 2 };

describe('hifz', () => {
  it('policy defaults', () => {
    expect(hifzPolicySchema.parse({})).toEqual({ pagesPerPara: 20, sabqiDays: 7, manzilCycleDays: 7 });
    expect(hifzPolicySchema.safeParse({ pagesPerPara: 0 }).success).toBe(false);
  });
  it('validates an entry', () => {
    expect(hifzEntryInputSchema.safeParse(base).success).toBe(true);
    for (const bad of [{ para: 0 }, { para: 31 }, { fromPage: 0 }, { toPage: 0 }, { kind: 'X' }, { rating: 'GREAT' }, { studentId: { $ne: 1 } }, { date: '2026-02-30' }, { mistakes: -1 }]) {
      expect(hifzEntryInputSchema.safeParse({ ...base, ...bad }).success).toBe(false);
    }
  });
  it('adds days across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('compresses pages into ranges within a para', () => {
    expect(compressPages([pageKey(1, 3), pageKey(1, 1), pageKey(1, 2), pageKey(1, 2), pageKey(2, 1), pageKey(1, 5)])).toEqual([{ para: 1, from: 1, to: 3 }, { para: 1, from: 5, to: 5 }, { para: 2, from: 1, to: 1 }]);
    expect(compressPages([])).toEqual([]);
  });
  it('progress counts each page once and finds completed paras', () => {
    const p = hifzProgress([sabaq('2026-01-01', 1, 1, 20), sabaq('2026-01-02', 1, 5, 6), sabaq('2026-01-03', 2, 1, 4)], 20);
    expect(p).toMatchObject({ pagesMemorized: 24, completedParas: [1], parasStarted: 2, last: { para: 2, page: 4 }, perPara: { 1: 20, 2: 4 } });
    expect(hifzProgress([], 20)).toMatchObject({ pagesMemorized: 0, completedParas: [], last: null });
    expect(hifzProgress([sabaq('2026-01-01', 1, 1, 10)], 10).completedParas).toEqual([1]); // school setting, not hardcoded 20
  });
  it('sabqi is the last N days, never today', () => {
    const s = [sabaq('2026-12-01', 1, 1, 2), sabaq('2026-12-06', 1, 3, 4), sabaq('2026-12-08', 1, 5, 6), sabaq('2026-11-20', 1, 9, 9)];
    expect(sabqiPlan(s, '2026-12-08', 7)).toEqual({ ranges: [{ para: 1, from: 1, to: 4 }], pages: 4 });
    expect(sabqiPlan([], '2026-12-08', 7)).toEqual({ ranges: [], pages: 0 });
  });
  it('manzil spreads older pages over the cycle and covers all of them', () => {
    const s = [sabaq('2026-10-01', 1, 1, 20), sabaq('2026-10-02', 2, 1, 1), sabaq('2026-12-07', 3, 1, 3)];
    const base = { sabqiDays: 7, manzilCycleDays: 7 };
    let covered = 0;
    for (let i = 0; i < 7; i++) { const m = manzilPlan(s, addDays('2026-12-08', i), base); covered += m.pages; expect(m.olderPages).toBe(21); expect(m.perDay).toBe(3); }
    expect(covered).toBe(21); // one full cycle touches every older page exactly once
    expect(manzilPlan(s, '2026-12-08', base).ranges.every((r) => r.para !== 3)).toBe(true); // recent pages are Sabqi, not Manzil
    expect(manzilPlan([], '2026-12-08', base)).toMatchObject({ olderPages: 0, perDay: 0, ranges: [] });
  });
  it('closed days are not counted, so every slice is still reached on school days', () => {
    const s = [sabaq('2026-10-01', 1, 1, 20), sabaq('2026-10-02', 2, 1, 1)];
    const base = { sabqiDays: 7, manzilCycleDays: 7 };
    const weekend = [5, 6]; // Friday and Saturday closed
    const dow = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
    // With the old calendar-day rotation, 14 consecutive days leave two of the seven slices only on closed days.
    const seen = new Set();
    for (let i = 0; i < 28; i++) { const d = addDays('2026-12-06', i); if (weekend.includes(dow(d))) continue; seen.add(manzilPlan(s, d, base, weekend).dayIndex); }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const oldWay = new Set();
    for (let i = 0; i < 28; i++) { const d = addDays('2026-12-06', i); if (weekend.includes(dow(d))) continue; oldWay.add(manzilPlan(s, d, base).dayIndex); }
    expect(oldWay.size).toBe(5);
  });
  it('a closed day repeats the last school day slice, and no weekend means the old rotation', () => {
    const s = [sabaq('2026-10-01', 1, 1, 20)];
    const base = { sabqiDays: 7, manzilCycleDays: 7 };
    expect(manzilPlan(s, '2026-12-11', base, [5, 6]).dayIndex).toBe(manzilPlan(s, '2026-12-10', base, [5, 6]).dayIndex); // Friday = Thursday's slice
    expect(manzilPlan(s, '2026-12-12', base, [5, 6]).dayIndex).toBe(manzilPlan(s, '2026-12-10', base, [5, 6]).dayIndex);
    expect(manzilPlan(s, '2026-12-13', base, [5, 6]).dayIndex).not.toBe(manzilPlan(s, '2026-12-10', base, [5, 6]).dayIndex);
    for (const d of [0, 1, 20000, 20800]) expect(schoolDayIndex(d, 7, [])).toBe(d % 7);
  });
  it('dated holidays are not counted: the day after a holiday continues the rotation', () => {
    const s = [sabaq('2026-10-01', 1, 1, 20)];
    const base = { sabqiDays: 7, manzilCycleDays: 7 };
    const eid = [{ from: '2026-12-14', to: '2026-12-16' }]; // Mon-Wed, school week Sun-Thu (Fri, Sat closed)
    const dow = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
    const open = [];
    for (let i = 0; i < 14; i++) { const d = addDays('2026-12-06', i); if ([5, 6].includes(dow(d)) || (d >= '2026-12-14' && d <= '2026-12-16')) continue; open.push(manzilPlan(s, d, base, [5, 6], eid).dayIndex); }
    for (let i = 1; i < open.length; i++) expect(open[i]).toBe((open[i - 1] % 7) + 1); // each school day follows the one before
    expect(manzilPlan(s, '2026-12-15', base, [5, 6], eid).dayIndex).toBe(manzilPlan(s, '2026-12-13', base, [5, 6], eid).dayIndex); // inside the holiday: last school day's slice
    expect(manzilPlan(s, '2026-12-17', base, [5, 6], []).dayIndex).not.toBe(manzilPlan(s, '2026-12-17', base, [5, 6], eid).dayIndex);
    expect(schoolDayIndex(20800, 7, [0, 1, 2, 3, 4, 5, 6])).toBe(20800 % 7);
  });
});
