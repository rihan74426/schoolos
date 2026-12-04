import { describe, expect, it } from 'vitest';
import { bookInputSchema, distributeMarks, parseChapterLines, planSyllabus, sessionEndDate, syllabusInputSchema, weeksBetween } from './syllabus.js';

const hex = 'a'.repeat(24);
const base = { gradeLevelId: hex, subjectId: hex, startsOn: '2026-01-04', endsOn: '2026-06-27', periodsPerWeek: 5, chapters: [{ title: 'One', periods: 5 }] };

describe('syllabus', () => {
  it('counts whole weeks inclusive', () => {
    expect(weeksBetween('2026-01-01', '2026-01-07')).toBe(1);
    expect(weeksBetween('2026-01-01', '2026-01-06')).toBe(0);
    expect(weeksBetween('2026-01-05', '2026-01-01')).toBe(0);
  });
  it('splits marks to an exact total', () => {
    expect(distributeMarks([1, 1, 1], 100)).toEqual([34, 33, 33]);
    for (const w of [[3, 5, 7], [1], [10, 1, 1, 1], [2, 2]]) expect(distributeMarks(w, 100).reduce((a, b) => a + b, 0)).toBe(100);
    expect(distributeMarks([], 10)).toEqual([]);
    expect(distributeMarks([0, 0], 10)).toEqual([0, 0]);
  });
  it('lays chapters across weeks', () => {
    const p = planSyllabus({ chapters: [{ title: 'A', periods: 7 }, { title: 'B', periods: 3 }], weeks: 4, periodsPerWeek: 5, totalMarks: 50 });
    expect(p.chapters.map((c) => [c.startWeek, c.endWeek])).toEqual([[1, 2], [2, 2]]);
    expect(p.chapters.map((c) => c.marks)).toEqual([35, 15]);
    expect(p).toMatchObject({ capacity: 20, needed: 10, sparePeriods: 10, shortfallPeriods: 0, fits: true });
  });
  it('flags a plan that does not fit', () => {
    const p = planSyllabus({ chapters: [{ title: 'A', periods: 8 }, { title: 'B', periods: 8 }], weeks: 3, periodsPerWeek: 5 });
    expect(p).toMatchObject({ fits: false, shortfallPeriods: 1, sparePeriods: 0 });
    expect(p.chapters.map((c) => c.fits)).toEqual([true, false]);
    expect(planSyllabus({ chapters: [{ title: 'A', periods: 1 }], weeks: 0, periodsPerWeek: 5 }).fits).toBe(false);
  });
  it('parses chapter lines', () => {
    expect(parseChapterLines('Algebra | 8\n\nSets | 4')).toEqual({ chapters: [{ title: 'Algebra', periods: 8 }, { title: 'Sets', periods: 4 }] });
    expect(parseChapterLines('Set | theory | 4')).toHaveProperty('error');
    expect(parseChapterLines('Algebra 8')).toMatchObject({ error: expect.stringContaining('Line 1') });
    expect(parseChapterLines('A | 2.5')).toHaveProperty('error');
  });
  it('parses an optional marks column', () => {
    expect(parseChapterLines('A | 5 | 20\nB | 4')).toEqual({ chapters: [{ title: 'A', periods: 5, marks: 20 }, { title: 'B', periods: 4 }] });
    expect(parseChapterLines('A | x | 20')).toHaveProperty('error');
  });
  it('custom marks must cover every chapter and sum to the total', () => {
    const ch = (m) => m.map((marks, i) => ({ title: `C${i}`, periods: 2, ...(marks === undefined ? {} : { marks }) }));
    expect(syllabusInputSchema.safeParse({ ...base, totalMarks: 50, chapters: ch([30, 20]) }).success).toBe(true);
    expect(syllabusInputSchema.safeParse({ ...base, totalMarks: 50, chapters: ch([30, 10]) }).success).toBe(false);
    expect(syllabusInputSchema.safeParse({ ...base, totalMarks: 50, chapters: ch([50, undefined]) }).success).toBe(false);
    expect(syllabusInputSchema.safeParse({ ...base, chapters: ch([30, 20]) }).success).toBe(false);
  });
  it('uses custom marks and subtracts non-teaching weeks', () => {
    const p = planSyllabus({ chapters: [{ title: 'A', periods: 5, marks: 30 }, { title: 'B', periods: 5, marks: 20 }], weeks: 10, periodsPerWeek: 5, totalMarks: 50, nonTeachingWeeks: 3 });
    expect(p).toMatchObject({ weeks: 7, calendarWeeks: 10, capacity: 35 });
    expect(p.chapters.map((c) => c.marks)).toEqual([30, 20]);
    expect(planSyllabus({ chapters: [{ title: 'A', periods: 1 }], weeks: 2, periodsPerWeek: 5, nonTeachingWeeks: 5 }).fits).toBe(false);
  });
  it('computes a 3, 6 or 12 month session end', () => {
    expect(sessionEndDate('2026-01-01', 3)).toBe('2026-03-31');
    expect(sessionEndDate('2026-01-04', 6)).toBe('2026-07-03');
    expect(sessionEndDate('2026-01-01', 12)).toBe('2026-12-31');
    expect(sessionEndDate('2026-01-31', 1)).toBe('2026-02-27');
  });
  it('validates input', () => {
    expect(syllabusInputSchema.safeParse(base).success).toBe(true);
    for (const bad of [{ chapters: [] }, { endsOn: '2026-01-01' }, { periodsPerWeek: 0 }, { gradeLevelId: { $ne: 1 } }, { chapters: [{ title: '', periods: 1 }] }]) {
      expect(syllabusInputSchema.safeParse({ ...base, ...bad }).success).toBe(false);
    }
    expect(bookInputSchema.safeParse({ gradeLevelId: hex, subjectId: hex, title: 'Math 6' }).success).toBe(true);
  });
});
