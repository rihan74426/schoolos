import { describe, expect, it } from 'vitest';
import { checkDecisions, promotionInputSchema, suggestDecision } from './promotion.js';

const a = 'a'.repeat(24), b = 'b'.repeat(24), c = 'c'.repeat(24);
describe('promotion', () => {
  it('suggests from the published result, never guesses without one', () => {
    expect(suggestDecision({ passed: true, isLastGrade: false })).toBe('PROMOTE');
    expect(suggestDecision({ passed: true, isLastGrade: true })).toBe('GRADUATE');
    expect(suggestDecision({ passed: false, isLastGrade: true })).toBe('RETAIN');
    expect(suggestDecision({ passed: null, isLastGrade: false })).toBeNull();
  });
  it('input needs ids, two different years, 1+ decisions', () => {
    const ok = { fromYearId: a, toYearId: b, sectionId: c, decisions: [{ studentId: a, decision: 'PROMOTE' }] };
    expect(promotionInputSchema.safeParse(ok).success).toBe(true);
    expect(promotionInputSchema.safeParse({ ...ok, toYearId: a }).success).toBe(false);
    expect(promotionInputSchema.safeParse({ ...ok, decisions: [] }).success).toBe(false);
    expect(promotionInputSchema.safeParse({ ...ok, decisions: [{ studentId: 'x', decision: 'PROMOTE' }] }).success).toBe(false);
    expect(promotionInputSchema.safeParse({ ...ok, decisions: [{ studentId: a, decision: 'SKIP' }] }).success).toBe(false);
  });
  it('plan must cover everyone once, with targets for promote and retain', () => {
    const base = { activeIds: [a, b], hasPromoteTarget: true, hasRetainTarget: true };
    expect(checkDecisions({ ...base, decisions: [{ studentId: a, decision: 'PROMOTE' }, { studentId: b, decision: 'RETAIN' }] })).toBeNull();
    expect(checkDecisions({ ...base, decisions: [{ studentId: a, decision: 'PROMOTE' }] })).toMatch(/1 student/);
    expect(checkDecisions({ ...base, decisions: [{ studentId: a, decision: 'PROMOTE' }, { studentId: a, decision: 'RETAIN' }] })).toMatch(/twice/);
    expect(checkDecisions({ ...base, decisions: [{ studentId: a, decision: 'PROMOTE' }, { studentId: c, decision: 'RETAIN' }] })).toMatch(/not active/);
    expect(checkDecisions({ ...base, hasPromoteTarget: false, decisions: [{ studentId: a, decision: 'PROMOTE' }, { studentId: b, decision: 'GRADUATE' }] })).toMatch(/next-class/);
    expect(checkDecisions({ ...base, hasRetainTarget: false, decisions: [{ studentId: a, decision: 'GRADUATE' }, { studentId: b, decision: 'RETAIN' }] })).toMatch(/retained/);
  });
});
