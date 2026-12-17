import { describe, expect, it } from 'vitest';
import { setupProgress } from './setup-progress.js';

const all = { logos: 1, currentYears: 1, gradeLevels: 1, sections: 1, classSubjects: 1, staff: 1, students: 1, attendanceSessions: 1 };

describe('setupProgress', () => {
  it('starts at 0 and points at the first required step', () => {
    const p = setupProgress({});
    expect(p).toMatchObject({ completed: 0, total: 7, requiredDone: 0, requiredTotal: 5 });
    expect(p.next?.key).toBe('academic-year');
  });
  it('needs both a class and a section for the structure step', () => {
    expect(setupProgress({ currentYears: 1, gradeLevels: 2 }).steps.find((s) => s.key === 'structure')?.done).toBe(false);
    expect(setupProgress({ currentYears: 1, gradeLevels: 2, sections: 1 }).next?.key).toBe('subjects');
  });
  it('optional steps never become the next step or block completion', () => {
    const { logos, staff, ...required } = all;
    void logos; void staff;
    const p = setupProgress(required);
    expect(p.next).toBeNull();
    expect(p.requiredDone).toBe(p.requiredTotal);
    expect(p.completed).toBe(5);
  });
  it('is complete when everything is saved', () => {
    expect(setupProgress(all)).toMatchObject({ completed: 7, next: null });
  });
  it('every phase from 1 to 6 appears and each step has an explanation', () => {
    const p = setupProgress({});
    expect([...new Set(p.steps.map((s) => s.phase))]).toEqual([1, 2, 3, 4, 5, 6]);
    for (const s of p.steps) expect(s.why.length).toBeGreaterThan(10);
  });
  it('names the prerequisites a step is waiting for, and clears them once saved', () => {
    const by = (p, key) => p.steps.find((s) => s.key === key);
    expect(by(setupProgress({}), 'students').blockedBy).toEqual(['structure']);
    expect(by(setupProgress({}), 'attendance').blockedBy).toEqual(['students', 'subjects']);
    expect(by(setupProgress({ currentYears: 1, gradeLevels: 1, sections: 1 }), 'students').blockedBy).toEqual([]);
    expect(by(setupProgress({}), 'academic-year').blockedBy).toEqual([]);
  });
  it('every prerequisite is an earlier step, so the first unfinished required step is never blocked', () => {
    const keys = setupProgress({}).steps.map((s) => s.key);
    setupProgress({}).steps.forEach((s, i) => s.requires.forEach((r) => expect(keys.indexOf(r)).toBeLessThan(i)));
    expect(setupProgress({}).next.blockedBy).toEqual([]);
  });
});
