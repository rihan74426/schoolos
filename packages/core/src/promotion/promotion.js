import { z } from 'zod';

export const PROMOTION_DECISIONS = ['PROMOTE', 'RETAIN', 'GRADUATE', 'WITHDRAW'];
const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

/** What the published result suggests. passed: true / false / null (no result). Never decides on its own for null. */
export function suggestDecision({ passed, isLastGrade }) {
  if (passed === true) return isLastGrade ? 'GRADUATE' : 'PROMOTE';
  if (passed === false) return 'RETAIN';
  return null;
}

export const promotionInputSchema = z.object({
  fromYearId: id,
  toYearId: id,
  sectionId: id,
  promoteSectionId: id.optional(),
  retainSectionId: id.optional(),
  decisions: z.array(z.object({ studentId: id, decision: z.enum(PROMOTION_DECISIONS) })).min(1).max(400),
}).refine((v) => v.fromYearId !== v.toYearId, { message: 'Choose a different year to move students into', path: ['toYearId'] });

/**
 * Every student of the section needs exactly one decision, and PROMOTE / RETAIN need their target section.
 * activeIds: ids of students currently enrolled and active in the source section.
 * Returns an error message, or null when the plan is complete.
 */
export function checkDecisions({ activeIds, decisions, hasPromoteTarget, hasRetainTarget }) {
  const seen = new Set();
  const active = new Set(activeIds);
  for (const d of decisions) {
    if (seen.has(d.studentId)) return 'A student appears twice in the plan.';
    seen.add(d.studentId);
    if (!active.has(d.studentId)) return 'The plan lists a student who is not active in this section.';
  }
  const missing = activeIds.filter((s) => !seen.has(s)).length;
  if (missing) return `${missing} student(s) have no decision yet.`;
  if (decisions.some((d) => d.decision === 'PROMOTE') && !hasPromoteTarget) return 'Choose the next-class section for promoted students.';
  if (decisions.some((d) => d.decision === 'RETAIN') && !hasRetainTarget) return 'Choose the section for retained students.';
  return null;
}

export const undoPromotionSchema = z.object({
  auditId: id,
  reason: z.string().trim().min(10, 'Give a reason of at least 10 characters').max(200),
});
