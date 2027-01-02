import { describe, expect, it } from 'vitest';
import { buildDemo, schoolDays } from './demo-data.js';

describe('demo data', () => {
  const d = buildDemo({ today: '2027-01-02', students: 120, sections: 6, days: 10 });
  it('is deterministic for a seed and differs between seeds', () => {
    expect(buildDemo({ today: '2027-01-02', students: 120, sections: 6, days: 10 })).toEqual(d);
    expect(buildDemo({ today: '2027-01-02', students: 120, sections: 6, days: 10, seed: 2 }).students[0]).not.toEqual(d.students[0]);
  });
  it('has the requested size, unique student numbers and phones, and only reserved synthetic phones', () => {
    expect(d.students).toHaveLength(120);
    expect(new Set(d.students.map((s) => s.number)).size).toBe(120);
    expect(new Set(d.guardians.map((g) => g.phone)).size).toBe(120);
    for (const g of d.guardians) expect(g.phone).toMatch(/^0170000\d{4}$/);
    expect(d.sections).toHaveLength(6);
  });
  it('attendance covers every section on every school day, never on Friday or Saturday', () => {
    expect(d.attendance).toHaveLength(6 * 10);
    for (const a of d.attendance) expect([5, 6]).not.toContain(new Date(`${a.date}T00:00:00Z`).getUTCDay());
    const perSection = d.students.filter((s) => s.sectionIndex === 0).length;
    expect(d.attendance[0].entries).toHaveLength(perSection);
  });
  it('school days are consecutive open days ending on or before today', () => {
    const days = schoolDays('2027-01-02', 5);
    expect(days).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']); // 1 and 2 Jan 2027 are Fri and Sat
  });
  it('refuses bad input', () => {
    expect(() => buildDemo({ today: 'nope' })).toThrow();
    expect(() => buildDemo({ today: '2027-01-02', students: 99999 })).toThrow();
  });
});
