import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { campusInputSchema, can, expansionProgress, groupByCampus, milestoneInputSchema, milestoneOverdue, milestoneStatusSchema, sectionCampusSchema } from "@schoolos/core";
import { AcademicYear, AuditEvent, Campus, Enrollment, ExpansionMilestone, GradeLevel, Section, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { isRealSchoolDate, todayInDhaka } from "./dates";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const isId = (v: unknown) => mongoose.isObjectIdOrHexString(v);
type CampusDoc = { _id: unknown; name: string; address?: string; status: string };
type MilestoneDoc = { _id: unknown; title: string; kind: string; campusId?: unknown; dueOn: string; status: string; note: string; version: number };
type SectionDoc = { _id: unknown; name: string; gradeLevelId: unknown; campusId?: unknown };

export type CampusesPage = {
  year: { id: string; name: string } | null;
  campuses: Array<{ campusId: string; name: string; address: string; sections: number; students: number; archived: boolean }>;
  unassigned: { sections: number; students: number };
  sections: Array<{ id: string; label: string; campusId: string }>;
  milestones: Array<{ id: string; title: string; kind: string; campusName: string; dueOn: string; status: string; note: string; version: number; overdue: boolean }>;
  progress: ReturnType<typeof expansionProgress>;
  canSet: boolean;
};

export async function getCampusesPage(actor: Actor): Promise<CampusesPage | null> {
  if (!can(actor.role, "campuses:read")) return null;
  const { institutionId } = actor;
  const today = todayInDhaka();
  const year = (await AcademicYear.findOne({ institutionId, isCurrent: true }).lean()) as unknown as { _id: unknown; name: string } | null;
  const [campuses, milestones] = await Promise.all([
    Campus.find({ institutionId }).sort({ name: 1 }).lean() as unknown as Promise<CampusDoc[]>,
    ExpansionMilestone.find({ institutionId }).sort({ dueOn: 1, createdAt: 1 }).lean() as unknown as Promise<MilestoneDoc[]>,
  ]);
  let sections: SectionDoc[] = [];
  let perSection: Array<{ _id: unknown; n: number }> = [];
  let levels: Array<{ _id: unknown; name: string }> = [];
  if (year) {
    [sections, perSection, levels] = await Promise.all([
      Section.find({ institutionId, academicYearId: year._id }).lean() as unknown as Promise<SectionDoc[]>,
      Enrollment.aggregate([{ $match: { institutionId: new mongoose.Types.ObjectId(String(institutionId)), academicYearId: year._id, status: "ACTIVE" } }, { $group: { _id: "$sectionId", n: { $sum: 1 } } }]) as Promise<Array<{ _id: unknown; n: number }>>,
      GradeLevel.find({ institutionId }, "name").lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
    ]);
  }
  const counts = new Map(perSection.map((r) => [String(r._id), r.n]));
  const g = groupByCampus(campuses.filter((c) => c.status === "ACTIVE").map((c) => ({ id: String(c._id), name: c.name })), sections.map((s) => ({ id: String(s._id), campusId: s.campusId ? String(s.campusId) : null })), counts);
  const meta = new Map(campuses.map((c) => [String(c._id), c]));
  const levelName = new Map(levels.map((l) => [String(l._id), l.name]));
  return {
    year: year ? { id: String(year._id), name: year.name } : null,
    campuses: g.campuses.map((c) => ({ ...c, address: meta.get(c.campusId)?.address ?? "" })),
    unassigned: g.unassigned,
    sections: sections.map((s) => ({ id: String(s._id), label: `${levelName.get(String(s.gradeLevelId)) ?? "Class"} ${s.name}`, campusId: s.campusId ? String(s.campusId) : "" })),
    milestones: milestones.map((m) => ({ id: String(m._id), title: m.title, kind: m.kind, campusName: m.campusId ? meta.get(String(m.campusId))?.name ?? "" : "", dueOn: m.dueOn, status: m.status, note: m.note, version: m.version, overdue: milestoneOverdue(m, today) })),
    progress: expansionProgress(milestones, today),
    canSet: can(actor.role, "campuses:set"),
  };
}

export async function createCampus(actor: Actor, input: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "campuses:set")) return fail("Only the owner, admin and principal manage campuses.");
  const p = campusInputSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the campus.");
  const { institutionId } = actor;
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      const [c] = await Campus.create([{ ...p.data, institutionId }], opts);
      await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "CAMPUS_CREATED", entityType: "Campus", entityId: String(c._id), metadata: { name: p.data.name } }], opts);
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return fail("A campus with this name already exists.");
    throw e;
  }
  return { ok: true };
}

/** A section belongs to one campus, or none. Both ids must belong to this school and the campus must be active. */
export async function setSectionCampus(actor: Actor, input: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "campuses:set")) return fail("Only the owner, admin and principal manage campuses.");
  const p = sectionCampusSchema.safeParse(input);
  if (!p.success) return fail("Check the section and campus.");
  const { institutionId } = actor;
  if (p.data.campusId && !(await Campus.exists({ _id: p.data.campusId, institutionId, status: "ACTIVE" }))) return fail("Campus not found");
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
    const opts = txn ? { session: txn } : {};
    const before = (await Section.findOneAndUpdate({ _id: p.data.sectionId, institutionId }, { $set: { campusId: p.data.campusId } }, { new: false, ...opts }).lean()) as unknown as SectionDoc | null;
    if (!before) return fail("Section not found");
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "SECTION_CAMPUS_SET", entityType: "Section", entityId: String(before._id), metadata: { before: before.campusId ? String(before.campusId) : null, after: p.data.campusId } }], opts);
    return { ok: true };
  });
}

export async function addMilestone(actor: Actor, input: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "campuses:set")) return fail("Only the owner, admin and principal set the expansion plan.");
  const p = milestoneInputSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the step.");
  const { institutionId } = actor;
  if (p.data.dueOn && !isRealSchoolDate(p.data.dueOn)) return fail("That date does not exist.");
  if (p.data.campusId && !(await Campus.exists({ _id: p.data.campusId, institutionId }))) return fail("Campus not found");
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const [m] = await ExpansionMilestone.create([{ ...p.data, institutionId, createdByMembershipId: actor.membershipId }], opts);
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "EXPANSION_STEP_ADDED", entityType: "ExpansionMilestone", entityId: String(m._id), metadata: { title: p.data.title, kind: p.data.kind, dueOn: p.data.dueOn } }], opts);
  });
  return { ok: true };
}

/** Move a step between planned, in progress and done. Needs the version seen; audits before and after. */
export async function setMilestoneStatus(actor: Actor, input: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "campuses:set")) return fail("Only the owner, admin and principal set the expansion plan.");
  const p = milestoneStatusSchema.safeParse(input);
  if (!p.success) return fail("Check the step and status.");
  const { institutionId } = actor;
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
    const opts = txn ? { session: txn } : {};
    const before = (await ExpansionMilestone.findOneAndUpdate(
      { _id: p.data.milestoneId, institutionId, version: p.data.version },
      { $set: { status: p.data.status, doneAt: p.data.status === "DONE" ? new Date() : null }, $inc: { version: 1 } },
      { new: false, ...opts },
    ).lean()) as unknown as MilestoneDoc | null;
    if (!before) return fail("This step changed meanwhile, or was not found. Reload and try again.");
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "EXPANSION_STEP_STATUS", entityType: "ExpansionMilestone", entityId: String(before._id), metadata: { title: before.title, before: before.status, after: p.data.status } }], opts);
    return { ok: true };
  });
}
