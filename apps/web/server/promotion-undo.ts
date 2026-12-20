import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { can, undoPromotionSchema } from "@schoolos/core";
import { AcademicYear, AttendanceSession, AuditEvent, Enrollment, Section, Student, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
type Applied = { _id: unknown; entityId: string; createdAt: Date; metadata: { fromYear: string; toYear: string; section: string; promoteSectionId: string | null; retainSectionId: string | null; counts: Record<string, number>; students: Record<string, string[]> } };

export type UndoableRow = { id: string; section: string; fromYear: string; toYear: string; at: string; counts: Record<string, number> };

const undoneIds = async (institutionId: unknown): Promise<Set<string>> => {
  const done = (await AuditEvent.find({ institutionId, action: "PROMOTION_UNDONE" }, "metadata.undoes").lean()) as unknown as Array<{ metadata: { undoes: string } }>;
  return new Set(done.map((d) => String(d.metadata?.undoes)));
};

/** The latest promotions that were applied and not yet undone. */
export async function listUndoablePromotions(actor: Actor): Promise<UndoableRow[]> {
  if (!can(actor.role, "promotion:manage")) return [];
  const { institutionId } = actor;
  const [events, undone] = await Promise.all([
    AuditEvent.find({ institutionId, action: "PROMOTION_APPLIED" }).sort({ createdAt: -1 }).limit(30).lean() as unknown as Promise<Applied[]>,
    undoneIds(institutionId),
  ]);
  return events.filter((e) => !undone.has(String(e._id))).slice(0, 15).map((e) => ({ id: String(e._id), section: e.metadata.section, fromYear: e.metadata.fromYear, toYear: e.metadata.toYear, at: e.createdAt.toISOString().slice(0, 10), counts: e.metadata.counts }));
}

/**
 * Put one applied promotion back: new-year enrollments are removed, old ones reopened, students restored.
 * Refused when anything changed since: a student already moved again, or attendance already taken in the new section.
 * Needs a reason; writes PROMOTION_UNDONE. Fees, marks and notices of the new year are not checked here.
 */
export async function undoPromotion(actor: Actor, input: unknown): Promise<Fail | { ok: true; restored: number }> {
  if (!can(actor.role, "promotion:manage")) return fail("You cannot manage promotion.");
  const p = undoPromotionSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the request.");
  const { institutionId } = actor;
  const ev = (await AuditEvent.findOne({ _id: p.data.auditId, institutionId, action: "PROMOTION_APPLIED" }).lean()) as unknown as Applied | null;
  if (!ev) return fail("Promotion not found");
  if ((await undoneIds(institutionId)).has(String(ev._id))) return fail("This promotion was already undone.");
  const m = ev.metadata;
  const [from, to, section] = await Promise.all([
    AcademicYear.findOne({ institutionId, name: m.fromYear }).lean() as unknown as Promise<{ _id: unknown } | null>,
    AcademicYear.findOne({ institutionId, name: m.toYear }).lean() as unknown as Promise<{ _id: unknown; startsOn: string } | null>,
    Section.findOne({ _id: ev.entityId, institutionId }).lean() as unknown as Promise<{ _id: unknown } | null>,
  ]);
  if (!from || !to || !section) return fail("The years or section of this promotion no longer exist.");
  const targetOf = (d: string) => (d === "PROMOTE" ? m.promoteSectionId : d === "RETAIN" ? m.retainSectionId : null);
  const moved = Object.entries(m.students).flatMap(([d, ids]) => ids.map((studentId) => ({ studentId, decision: d })));
  // Check everything first so a refusal changes nothing.
  for (const r of moved) {
    const target = targetOf(r.decision);
    if (!target) continue;
    if (!(await Enrollment.exists({ institutionId, studentId: r.studentId, academicYearId: to._id, sectionId: target, status: "ACTIVE" }))) return fail("A student has moved again since. Undo is no longer safe.");
    if (await AttendanceSession.exists({ institutionId, sectionId: target, date: { $gte: to.startsOn }, "entries.studentId": r.studentId })) return fail("Attendance was already taken in the new section. Undo is no longer safe.");
  }
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      for (const r of moved) {
        const target = targetOf(r.decision);
        if (target) {
          const del = await Enrollment.deleteOne({ institutionId, studentId: r.studentId, academicYearId: to._id, sectionId: target, status: "ACTIVE" }, opts);
          if (del.deletedCount !== 1) throw new Error("MOVED");
        }
        const reopened = await Enrollment.updateOne({ institutionId, studentId: r.studentId, academicYearId: from._id, sectionId: section._id, status: { $in: ["COMPLETED", "WITHDRAWN"] } }, { $set: { status: "ACTIVE" }, $unset: { endsOn: 1 } }, opts);
        if (reopened.modifiedCount !== 1) throw new Error("MOVED");
        const filter = r.decision === "GRADUATE" ? { status: "ALUMNI" } : r.decision === "WITHDRAW" ? { status: "WITHDRAWN" } : { status: "ACTIVE", sectionId: target };
        const set = target ? { sectionId: section._id } : { status: "ACTIVE" };
        const s = await Student.updateOne({ _id: r.studentId, institutionId, ...filter }, { $set: set }, opts);
        if (s.matchedCount !== 1) throw new Error("MOVED");
      }
      await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "PROMOTION_UNDONE", entityType: "Section", entityId: ev.entityId, metadata: { undoes: String(ev._id), reason: p.data.reason, fromYear: m.fromYear, toYear: m.toYear, section: m.section, counts: m.counts } }], opts);
    });
  } catch (e) {
    if ((e as Error).message === "MOVED") return fail("A student changed while undoing. Reload and check the section before trying again.");
    throw e;
  }
  return { ok: true, restored: moved.length };
}
