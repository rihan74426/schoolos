import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { can, departmentGoalSchema, departmentProgress, goalPercent, goalRemaining, groupByDepartment, progressUpdateSchema } from "@schoolos/core";
import { AcademicYear, AuditEvent, DepartmentGoal, Enrollment, GradeLevel, Section, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const isId = (v: unknown) => mongoose.isObjectIdOrHexString(v);
type Year = { _id: unknown; name: string; isCurrent: boolean };
type Level = { _id: unknown; name: string; sortOrder: number; department?: string };
type GoalDoc = { _id: unknown; department: string; title: string; target: number; unit: string; current: number; version: number; updates: Array<{ value: number; note: string; at: Date }> };

const yearOf = async (actor: Actor, yearId: unknown) =>
  (isId(yearId) ? await AcademicYear.findOne({ _id: yearId, institutionId: actor.institutionId }).lean() : await AcademicYear.findOne({ institutionId: actor.institutionId, isCurrent: true }).lean()) as unknown as Year | null;

export type GoalView = { id: string; title: string; target: number; unit: string; current: number; percent: number; remaining: number; version: number; lastNote: string };
export type DepartmentView = { name: string; total: number; classes: Array<{ gradeLevelId: string; name: string; students: number }>; goals: GoalView[]; progress: number | null };
export type DepartmentsPage = { year: { id: string; name: string }; years: Array<{ id: string; name: string }>; departments: DepartmentView[]; unassigned: Array<{ gradeLevelId: string; name: string; students: number }>; totalStudents: number; canSet: boolean };

/** Students per class are counted from ACTIVE enrollments of the chosen year, then rolled up by the department set on each class. */
export async function getDepartmentsPage(actor: Actor, yearId?: unknown): Promise<DepartmentsPage | null> {
  if (!can(actor.role, "departments:read")) return null;
  const { institutionId } = actor;
  const [year, years] = await Promise.all([yearOf(actor, yearId), AcademicYear.find({ institutionId }).sort({ startsOn: -1 }).lean() as unknown as Promise<Year[]>]);
  if (!year) return null;
  const [levels, sections, perSection, goals] = await Promise.all([
    GradeLevel.find({ institutionId, status: { $ne: "ARCHIVED" } }).lean() as unknown as Promise<Level[]>,
    Section.find({ institutionId, academicYearId: year._id }, "gradeLevelId").lean() as unknown as Promise<Array<{ _id: unknown; gradeLevelId: unknown }>>,
    Enrollment.aggregate([{ $match: { institutionId: new mongoose.Types.ObjectId(String(institutionId)), academicYearId: year._id, status: "ACTIVE" } }, { $group: { _id: "$sectionId", n: { $sum: 1 } } }]) as Promise<Array<{ _id: unknown; n: number }>>,
    DepartmentGoal.find({ institutionId, academicYearId: year._id }).sort({ createdAt: 1 }).lean() as unknown as Promise<GoalDoc[]>,
  ]);
  const levelOfSection = new Map(sections.map((s) => [String(s._id), String(s.gradeLevelId)]));
  const counts = new Map<string, number>();
  let totalStudents = 0;
  for (const r of perSection) {
    const lv = levelOfSection.get(String(r._id));
    if (!lv) continue;
    counts.set(lv, (counts.get(lv) ?? 0) + r.n);
    totalStudents += r.n;
  }
  const grouped = groupByDepartment(levels.map((l) => ({ id: String(l._id), name: l.name, department: l.department, sortOrder: l.sortOrder })), counts);
  const goalsOf = (dept: string): GoalView[] => goals.filter((g) => g.department === dept).map((g) => ({
    id: String(g._id), title: g.title, target: g.target, unit: g.unit, current: g.current, percent: goalPercent(g), remaining: goalRemaining(g), version: g.version, lastNote: g.updates.at(-1)?.note ?? "",
  }));
  return {
    year: { id: String(year._id), name: year.name }, years: years.map((y) => ({ id: String(y._id), name: y.name })),
    departments: grouped.departments.map((d) => ({ ...d, goals: goalsOf(d.name), progress: departmentProgress(goals.filter((g) => g.department === d.name)) })),
    unassigned: grouped.unassigned, totalStudents, canSet: can(actor.role, "departments:set"),
  };
}

/** A goal needs a department that exists on some class of this school, so a typo cannot create a ghost department. */
export async function addDepartmentGoal(actor: Actor, input: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "departments:set")) return fail("Only the owner, admin and principal set department goals.");
  const p = departmentGoalSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the goal.");
  const { institutionId } = actor;
  if (!(await yearOf(actor, p.data.academicYearId))) return fail("Academic year not found");
  if (!(await GradeLevel.exists({ institutionId, department: p.data.department }))) return fail("Choose a department that has at least one class.");
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const [g] = await DepartmentGoal.create([{ ...p.data, institutionId, createdByMembershipId: actor.membershipId }], opts);
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "DEPARTMENT_GOAL_SET", entityType: "DepartmentGoal", entityId: String(g._id), metadata: { department: p.data.department, title: p.data.title, target: p.data.target, unit: p.data.unit } }], opts);
  });
  return { ok: true };
}

/** Record how far a department has come. Needs the version you saw, keeps the last 50 updates, audits before and after. */
export async function updateDepartmentProgress(actor: Actor, input: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "departments:update")) return fail("You cannot update department progress.");
  const p = progressUpdateSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the value.");
  const { institutionId, membershipId } = actor;
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
    const opts = txn ? { session: txn } : {};
    const before = (await DepartmentGoal.findOneAndUpdate(
      { _id: p.data.goalId, institutionId, version: p.data.version },
      { $set: { current: p.data.value }, $inc: { version: 1 }, $push: { updates: { $each: [{ value: p.data.value, note: p.data.note, byMembershipId: membershipId, at: new Date() }], $slice: -50 } } },
      { new: false, ...opts },
    ).lean()) as unknown as GoalDoc | null;
    if (!before) return fail("This goal changed meanwhile, or was not found. Reload and try again.");
    await AuditEvent.create([{ institutionId, actorMembershipId: membershipId, action: "DEPARTMENT_PROGRESS", entityType: "DepartmentGoal", entityId: String(before._id), metadata: { department: before.department, title: before.title, before: before.current, after: p.data.value, note: p.data.note } }], opts);
    return { ok: true };
  });
}
