import "server-only";
import type { ClientSession } from "mongoose";
import { APPLICATION_STATUSES, applicantKey, applicationConvertSchema, applicationInputSchema, applicationStatusSchema, can, canTransition } from "@schoolos/core";
import { AcademicYear, Application, AuditEvent, GradeLevel, Section, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { createStudent } from "./students";

type Fail = { ok: false; error: string };
type Ok = { ok: true };
const isDup = (e: unknown) => (e as { code?: number }).code === 11000;
const LOCK_MS = 5 * 60 * 1000;
const PAGE = 100;

async function audit(actor: Actor, action: string, entityId: unknown, metadata: Record<string, unknown>, txn: ClientSession | null) {
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action, entityType: "Application", entityId: String(entityId), metadata }], txn ? { session: txn } : {});
}

export async function createApplication(input: unknown, actor: Actor): Promise<Fail | Ok> {
  const parsed = applicationInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid application" };
  const { dateOfBirth, guardian, gradeLevelId, ...rest } = parsed.data;
  const { institutionId } = actor;
  const [year, level] = await Promise.all([
    AcademicYear.findOne({ institutionId, isCurrent: true }).lean() as unknown as Promise<{ _id: unknown } | null>,
    GradeLevel.exists({ _id: gradeLevelId, institutionId }),
  ]);
  if (!year) return { ok: false, error: "Set a current academic year first" };
  if (!level) return { ok: false, error: "Class not found" };
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const [row] = await Application.create([{
        institutionId, academicYearId: year._id, gradeLevelId, ...rest, guardian,
        nameKey: applicantKey(rest.firstName, rest.lastName),
        ...(dateOfBirth ? { dateOfBirth: new Date(`${dateOfBirth}T00:00:00Z`) } : {}),
        createdByMembershipId: actor.membershipId,
      }], txn ? { session: txn } : {});
      await audit(actor, "APPLICATION_CREATED", row._id, { gradeLevelId }, txn);
    });
    return { ok: true };
  } catch (e) {
    if (isDup(e)) return { ok: false, error: "This child already has a live application for that class" };
    throw e;
  }
}

/** Move an application along the allowed flow. Accept/reject need `admissions:decide`. Guarded so two clicks make one change. */
export async function changeStatus(input: unknown, actor: Actor): Promise<Fail | Ok> {
  const parsed = applicationStatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid change" };
  const { applicationId, status: to, reason } = parsed.data;
  const { institutionId } = actor;
  if (to === "ENROLLED") return { ok: false, error: "Use Convert to enrol an accepted applicant" };
  if ((to === "ACCEPTED" || to === "REJECTED") && !can(actor.role, "admissions:decide")) return { ok: false, error: "Only the principal can accept or reject" };
  const from = APPLICATION_STATUSES.filter((s) => canTransition(s, to));
  try {
    return await withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok> => {
      const opts = txn ? { session: txn } : {};
      const before = (await Application.findOneAndUpdate(
        { _id: applicationId, institutionId, status: { $in: from } },
        to === "APPLIED"
          ? { $set: { status: to }, $unset: { decisionReason: "", decidedByMembershipId: "", decidedAt: "" } }
          : { $set: { status: to, decidedByMembershipId: actor.membershipId, decidedAt: new Date(), ...(reason ? { decisionReason: reason } : {}) } },
        { new: false, ...opts },
      ).lean()) as unknown as { status: string } | null;
      if (!before) return { ok: false, error: "That change is no longer possible. Reload the list." };
      await audit(actor, "APPLICATION_STATUS_CHANGED", applicationId, { from: before.status, to, reason: reason ?? null }, txn);
      return { ok: true };
    });
  } catch (e) {
    if (isDup(e)) return { ok: false, error: "This child already has a live application for that class" };
    throw e;
  }
}

/**
 * Turn an ACCEPTED application into a Student (guardian linked, optionally enrolled) through createStudent.
 * A short-lived lock makes a double click or two staff convert once; a failed attempt releases it.
 */
class ConvertConflict extends Error {}

export async function convertApplication(input: unknown, actor: Actor): Promise<Fail | { ok: true; studentId: string }> {
  const parsed = applicationConvertSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid conversion" };
  const { applicationId, studentNumber, sectionId } = parsed.data;
  const { institutionId } = actor;
  if (!can(actor.role, "student:write")) return { ok: false, error: "You cannot create students" };
  if (sectionId) {
    const app = (await Application.findOne({ _id: applicationId, institutionId }, "gradeLevelId").lean()) as unknown as { gradeLevelId: unknown } | null;
    const section = (await Section.findOne({ _id: sectionId, institutionId }, "gradeLevelId").lean()) as unknown as { gradeLevelId: unknown } | null;
    if (!app) return { ok: false, error: "Application not found" };
    if (!section || String(section.gradeLevelId) !== String(app.gradeLevelId)) return { ok: false, error: "Pick a section of the class applied for" };
  }
  const now = new Date();
  const claimed = (await Application.findOneAndUpdate(
    { _id: applicationId, institutionId, status: "ACCEPTED", $or: [{ convertLock: { $exists: false } }, { convertLock: { $lt: new Date(now.getTime() - LOCK_MS) } }] },
    { $set: { convertLock: now } },
    { new: true },
  ).lean()) as unknown as { firstName: string; lastName?: string; dateOfBirth?: Date; gender?: string; guardian: { fullName: string; phone: string; relationship?: string; email?: string } } | null;
  if (!claimed) return { ok: false, error: "Only an accepted application can be converted, and only once" };
  const release = () => Application.updateOne({ _id: applicationId, institutionId, convertLock: now }, { $unset: { convertLock: "" } });
  try {
    const created = await createStudent({
      studentNumber, firstName: claimed.firstName, lastName: claimed.lastName ?? "",
      ...(claimed.dateOfBirth ? { dateOfBirth: claimed.dateOfBirth.toISOString().slice(0, 10) } : {}),
      ...(claimed.gender ? { gender: claimed.gender } : {}),
      guardian: { fullName: claimed.guardian.fullName, phone: claimed.guardian.phone, relationship: claimed.guardian.relationship ?? "Guardian", ...(claimed.guardian.email ? { email: claimed.guardian.email } : {}), isPrimary: true },
    }, sectionId, actor, async (studentId, txn) => {
      // Same transaction as the student, guardian, enrollment and audit: all commit or none.
      const res = await Application.updateOne(
        { _id: applicationId, institutionId, status: "ACCEPTED", convertLock: now },
        { $set: { status: "ENROLLED", studentId }, $unset: { convertLock: "" } },
        txn ? { session: txn } : {},
      );
      if (res.modifiedCount === 0) throw new ConvertConflict();
      await audit(actor, "APPLICATION_CONVERTED", applicationId, { studentId, enrolled: Boolean(sectionId) }, txn);
    });
    if (!created.ok) { await release(); return created; }
    return { ok: true, studentId: created.id };
  } catch (e) {
    if (e instanceof ConvertConflict) return { ok: false, error: "The application changed meanwhile. Reload and retry." };
    await release();
    throw e;
  }
}

export async function listApplications(actor: Actor, opts: { status?: string; page?: number } = {}) {
  const { institutionId } = actor;
  const status = APPLICATION_STATUSES.includes(opts.status as never) ? opts.status : undefined;
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const filter = { institutionId, ...(status ? { status } : {}) };
  const [rows, counts, levels, year] = await Promise.all([
    Application.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE).lean() as unknown as Promise<Array<{
      _id: unknown; firstName: string; lastName?: string; status: string; gradeLevelId: unknown; guardian: { fullName: string; phone: string }; note?: string; decisionReason?: string; studentId?: unknown; createdAt: Date;
    }>>,
    Application.aggregate([{ $match: { institutionId: actor.institutionId } }, { $group: { _id: "$status", n: { $sum: 1 } } }]) as unknown as Promise<Array<{ _id: string; n: number }>>,
    GradeLevel.find({ institutionId }).sort({ name: 1 }).lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
    AcademicYear.findOne({ institutionId, isCurrent: true }).lean() as unknown as Promise<{ _id: unknown } | null>,
  ]);
  const sections = year
    ? ((await Section.find({ institutionId, academicYearId: year._id, status: "ACTIVE" }).sort({ name: 1 }).lean()) as unknown as Array<{ _id: unknown; name: string; gradeLevelId: unknown }>)
    : [];
  const levelName = new Map(levels.map((l) => [String(l._id), l.name]));
  return {
    page,
    pageSize: PAGE,
    counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) as Record<string, number>,
    classes: levels.map((l) => ({ id: String(l._id), name: l.name })),
    applications: rows.map((r) => ({
      id: String(r._id), name: [r.firstName, r.lastName].filter(Boolean).join(" "), status: r.status, className: levelName.get(String(r.gradeLevelId)) ?? "—",
      guardian: r.guardian.fullName, phone: r.guardian.phone, note: r.note ?? "", reason: r.decisionReason ?? "", studentId: r.studentId ? String(r.studentId) : "", at: r.createdAt.toISOString().slice(0, 10),
      sections: sections.filter((s) => String(s.gradeLevelId) === String(r.gradeLevelId)).map((s) => ({ id: String(s._id), name: s.name })),
    })),
  };
}

