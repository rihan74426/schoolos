import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { can, checkDecisions, promotionInputSchema, suggestDecision } from "@schoolos/core";
import { AcademicYear, AuditEvent, Enrollment, Exam, GradeLevel, ResultSnapshot, Section, Student, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const isId = (v: unknown) => mongoose.isObjectIdOrHexString(v);
const dup = (e: unknown) => (e as { code?: number }).code === 11000;
type Year = { _id: unknown; name: string; startsOn: string; endsOn: string };
type Sec = { _id: unknown; name: string; gradeLevelId: unknown; academicYearId: unknown };
type Level = { _id: unknown; name: string; sortOrder: number };

export type PromotionRow = { studentId: string; studentNumber: string; name: string; passed: boolean | null; suggestion: string | null };
export type PromotionSheet = {
  section: { id: string; name: string; grade: string };
  fromYear: string; toYear: string; isLastGrade: boolean; resultFrom: string | null;
  students: PromotionRow[];
  promoteTargets: Array<{ id: string; name: string }>;
  retainTargets: Array<{ id: string; name: string }>;
};

async function context(actor: Actor, fromYearId: unknown, toYearId: unknown, sectionId: unknown) {
  if (!can(actor.role, "promotion:manage")) return fail("You cannot manage promotion.");
  if (![fromYearId, toYearId, sectionId].every(isId)) return fail("Not found");
  const { institutionId } = actor;
  const [from, to, section] = await Promise.all([
    AcademicYear.findOne({ _id: fromYearId, institutionId }).lean() as unknown as Promise<Year | null>,
    AcademicYear.findOne({ _id: toYearId, institutionId }).lean() as unknown as Promise<Year | null>,
    Section.findOne({ _id: sectionId, institutionId }).lean() as unknown as Promise<Sec | null>,
  ]);
  if (!from || !to || !section) return fail("Not found");
  if (String(section.academicYearId) !== String(from._id)) return fail("That section is not in the year you are moving from.");
  if (to.startsOn <= from.startsOn) return fail("The new year must start after the year you are moving from.");
  const levels = (await GradeLevel.find({ institutionId }).sort({ sortOrder: 1, name: 1 }).lean()) as unknown as Level[];
  const at = levels.findIndex((l) => String(l._id) === String(section.gradeLevelId));
  if (at < 0) return fail("Not found");
  const next = levels[at + 1] ?? null;
  return { ok: true as const, from, to, section, level: levels[at], next };
}

const activeRoster = async (institutionId: unknown, sectionId: unknown, yearId: unknown) => {
  const enr = (await Enrollment.find({ institutionId, sectionId, academicYearId: yearId, status: "ACTIVE" }, "studentId").lean()) as unknown as Array<{ studentId: unknown }>;
  const ids = enr.map((e) => e.studentId);
  return (await Student.find({ institutionId, _id: { $in: ids }, status: "ACTIVE" }, "studentNumber firstName lastName").lean()) as unknown as Array<{ _id: unknown; studentNumber: string; firstName: string; lastName?: string }>;
};

/** The review sheet: each active student with the pass or fail of the latest published exam of the class this year. */
export async function getPromotionSheet(actor: Actor, fromYearId: unknown, toYearId: unknown, sectionId: unknown): Promise<Fail | { ok: true; sheet: PromotionSheet }> {
  const c = await context(actor, fromYearId, toYearId, sectionId);
  if (!c.ok) return c;
  const { institutionId } = actor;
  const roster = await activeRoster(institutionId, c.section._id, c.from._id);
  const exam = (await Exam.findOne({ institutionId, academicYearId: c.from._id, gradeLevelId: c.section.gradeLevelId, status: "PUBLISHED" }).sort({ publishedAt: -1 }).lean()) as unknown as { _id: unknown; name: string } | null;
  const snap = exam ? ((await ResultSnapshot.findOne({ institutionId, examId: exam._id }).sort({ version: -1 }).lean()) as unknown as { results: Array<{ studentId: string; passed: boolean }> } | null) : null;
  const passedOf = new Map((snap?.results ?? []).map((r) => [String(r.studentId), r.passed]));
  const isLastGrade = !c.next;
  const [promoteTargets, retainTargets] = await Promise.all([
    c.next ? (Section.find({ institutionId, academicYearId: c.to._id, gradeLevelId: c.next._id, status: "ACTIVE" }).sort({ name: 1 }).lean() as unknown as Promise<Sec[]>) : Promise.resolve([] as Sec[]),
    Section.find({ institutionId, academicYearId: c.to._id, gradeLevelId: c.section.gradeLevelId, status: "ACTIVE" }).sort({ name: 1 }).lean() as unknown as Promise<Sec[]>,
  ]);
  const pick = (s: Sec) => ({ id: String(s._id), name: s.name });
  return {
    ok: true,
    sheet: {
      section: { id: String(c.section._id), name: c.section.name, grade: c.level.name },
      fromYear: c.from.name, toYear: c.to.name, isLastGrade, resultFrom: exam?.name ?? null,
      students: roster.map((s) => {
        const passed = passedOf.has(String(s._id)) ? Boolean(passedOf.get(String(s._id))) : null;
        return { studentId: String(s._id), studentNumber: s.studentNumber, name: [s.firstName, s.lastName].filter(Boolean).join(" "), passed, suggestion: suggestDecision({ passed, isLastGrade }) };
      }).sort((a, b) => a.studentNumber.localeCompare(b.studentNumber, undefined, { numeric: true })),
      promoteTargets: promoteTargets.map(pick), retainTargets: retainTargets.map(pick),
    },
  };
}

/**
 * Applies a reviewed plan for one section. Everyone active in the section needs a decision. Each student is moved only if their
 * enrollment is still ACTIVE (guarded write), so a second click or a race cannot move anyone twice.
 */
export async function applyPromotion(actor: Actor, input: unknown): Promise<Fail | { ok: true; moved: number }> {
  if (!can(actor.role, "promotion:manage")) return fail("You cannot manage promotion.");
  const parsed = promotionInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the plan.");
  const p = parsed.data;
  const c = await context(actor, p.fromYearId, p.toYearId, p.sectionId);
  if (!c.ok) return c;
  const { institutionId } = actor;
  const targetOk = async (id: string | undefined, gradeLevelId: unknown) => (id ? Section.exists({ _id: id, institutionId, academicYearId: c.to._id, gradeLevelId, status: "ACTIVE" }) : null);
  if (p.promoteSectionId && (!c.next || !(await targetOk(p.promoteSectionId, c.next._id)))) return fail("Choose a section of the next class in the new year.");
  if (p.retainSectionId && !(await targetOk(p.retainSectionId, c.section.gradeLevelId))) return fail("Choose a section of the same class in the new year.");
  const roster = await activeRoster(institutionId, c.section._id, c.from._id);
  const problem = checkDecisions({ activeIds: roster.map((s) => String(s._id)), decisions: p.decisions, hasPromoteTarget: Boolean(p.promoteSectionId), hasRetainTarget: Boolean(p.retainSectionId) });
  if (problem) return fail(problem);
  if (p.decisions.some((d) => d.decision === "GRADUATE") && c.next) return fail("Only the last class can graduate. Promote or retain these students.");

  const byDecision: Record<string, string[]> = { PROMOTE: [], RETAIN: [], GRADUATE: [], WITHDRAW: [] };
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      for (const d of p.decisions) {
        const leaving = d.decision === "WITHDRAW" ? "WITHDRAWN" : "COMPLETED";
        const closed = await Enrollment.updateOne({ institutionId, studentId: d.studentId, academicYearId: c.from._id, sectionId: c.section._id, status: "ACTIVE" }, { $set: { status: leaving, endsOn: c.from.endsOn } }, opts);
        if (closed.modifiedCount !== 1) throw new Error("MOVED");
        const target = d.decision === "PROMOTE" ? p.promoteSectionId : d.decision === "RETAIN" ? p.retainSectionId : null;
        if (target) {
          await Enrollment.create([{ institutionId, studentId: d.studentId, sectionId: target, academicYearId: c.to._id, startsOn: c.to.startsOn }], opts);
          await Student.updateOne({ _id: d.studentId, institutionId, status: "ACTIVE" }, { $set: { sectionId: target } }, opts);
        } else {
          await Student.updateOne({ _id: d.studentId, institutionId, status: "ACTIVE" }, { $set: { status: d.decision === "GRADUATE" ? "ALUMNI" : "WITHDRAWN" } }, opts);
        }
        byDecision[d.decision].push(d.studentId);
      }
      await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "PROMOTION_APPLIED", entityType: "Section", entityId: String(c.section._id), metadata: { fromYear: c.from.name, toYear: c.to.name, section: c.section.name, promoteSectionId: p.promoteSectionId ?? null, retainSectionId: p.retainSectionId ?? null, counts: Object.fromEntries(Object.entries(byDecision).map(([k, v]) => [k, v.length])), students: byDecision } }], opts);
    });
  } catch (e) {
    if ((e as Error).message === "MOVED") return fail("Someone already moved a student in this section. Reload and review again.");
    if (dup(e)) return fail("A student already has an enrollment in the new year. Reload and review again.");
    throw e;
  }
  return { ok: true, moved: p.decisions.length };
}

export type PromotionOverview = { years: Array<{ id: string; name: string; current: boolean }>; sections: Array<{ id: string; name: string; grade: string; waiting: number }> };

/** Sections of a year with how many active students still wait for a decision. */
export async function promotionOverview(actor: Actor, fromYearId: unknown): Promise<PromotionOverview> {
  const empty = { years: [], sections: [] };
  if (!can(actor.role, "promotion:manage")) return empty;
  const { institutionId } = actor;
  const years = (await AcademicYear.find({ institutionId }).sort({ startsOn: -1 }).lean()) as unknown as Array<Year & { isCurrent: boolean }>;
  const from = isId(fromYearId) ? years.find((y) => String(y._id) === String(fromYearId)) : years.find((y) => y.isCurrent) ?? years[0];
  if (!from) return { years: years.map((y) => ({ id: String(y._id), name: y.name, current: y.isCurrent })), sections: [] };
  const [sections, levels, counts] = await Promise.all([
    Section.find({ institutionId, academicYearId: from._id, status: "ACTIVE" }).lean() as unknown as Promise<Sec[]>,
    GradeLevel.find({ institutionId }).sort({ sortOrder: 1, name: 1 }).lean() as unknown as Promise<Level[]>,
    Enrollment.aggregate([{ $match: { institutionId: new mongoose.Types.ObjectId(String(institutionId)), academicYearId: from._id, status: "ACTIVE" } }, { $group: { _id: "$sectionId", n: { $sum: 1 } } }]) as Promise<Array<{ _id: unknown; n: number }>>,
  ]);
  const n = new Map(counts.map((x) => [String(x._id), x.n]));
  const rank = new Map(levels.map((l, i) => [String(l._id), i]));
  const name = new Map(levels.map((l) => [String(l._id), l.name]));
  return {
    years: years.map((y) => ({ id: String(y._id), name: y.name, current: y.isCurrent })),
    sections: sections.sort((a, b) => (rank.get(String(a.gradeLevelId)) ?? 0) - (rank.get(String(b.gradeLevelId)) ?? 0) || a.name.localeCompare(b.name)).map((s) => ({ id: String(s._id), name: s.name, grade: name.get(String(s.gradeLevelId)) ?? "", waiting: n.get(String(s._id)) ?? 0 })),
  };
}
