import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import type { ClientSession } from "mongoose";
import { can, HIFZ_POLICY_DEFAULTS, hifzEntryInputSchema, hifzPolicySchema, hifzProgress, manzilPlan, sabqiPlan } from "@schoolos/core";
import { AuditEvent, HifzEntry, Section, Student, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { todayInDhaka } from "./dates";
import { getInstitutionPolicy } from "./policy";
import { listHolidayRanges } from "./holidays";
import { studentScope } from "./students";

type Fail = { ok: false; error: string };
type Ok = { ok: true };
const isDup = (e: unknown) => (e as { code?: number }).code === 11000;
const nameOf = (s: { firstName: string; lastName?: string }) => [s.firstName, s.lastName].filter(Boolean).join(" ");

type Sabaq = { date: string; para: number; fromPage: number; toPage: number };
type StudentDoc = { _id: unknown; studentNumber: string; firstName: string; lastName?: string; sectionId?: unknown };

/** School settings with safe defaults when the policy predates the hifz block. */
/** Weekdays the school is closed (0 = Sunday ... 6 = Saturday), from the calendar policy. */
async function closedWeekdays(institutionId: unknown): Promise<number[]> {
  const p = (await getInstitutionPolicy(institutionId))?.policy as { calendar?: { weekendDays?: number[] } } | undefined;
  return p?.calendar?.weekendDays ?? [];
}

export async function hifzSettings(institutionId: unknown) {
  const raw = (await getInstitutionPolicy(institutionId))?.policy as { hifz?: unknown } | undefined;
  const parsed = hifzPolicySchema.safeParse(raw?.hifz ?? {});
  return parsed.success ? parsed.data : { ...HIFZ_POLICY_DEFAULTS };
}

/** A student this actor may work with: ACTIVE, in a section they are assigned to (leadership: any). Else null. */
async function scopedStudent(actor: Actor, studentId: string): Promise<StudentDoc | null> {
  if (!isObjectIdOrHexString(studentId)) return null;
  const s = (await Student.findOne({ _id: studentId, institutionId: actor.institutionId, status: "ACTIVE" }).lean()) as unknown as StudentDoc | null;
  if (!s) return null;
  if (!can(actor.role, "hifz:any-section")) {
    const scope = await studentScope(actor);
    if (scope && !scope.includes(String(s.sectionId))) return null;
  }
  return s;
}

export async function recordEntry(input: unknown, actor: Actor): Promise<Ok | Fail> {
  const parsed = hifzEntryInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid entry" };
  const e = parsed.data;
  if (e.date > todayInDhaka()) return { ok: false, error: "Future dates are not allowed" };
  const { institutionId } = actor;
  const settings = await hifzSettings(institutionId);
  if (e.toPage > settings.pagesPerPara) return { ok: false, error: `A para has ${settings.pagesPerPara} pages in this school` };
  const student = await scopedStudent(actor, e.studentId);
  if (!student) return { ok: false, error: "Student not found" };
  try {
    await HifzEntry.create({ institutionId, ...e, sectionId: student.sectionId, recordedByMembershipId: actor.membershipId });
    return { ok: true };
  } catch (err) {
    if (isDup(err)) return { ok: false, error: "Already recorded" };
    throw err;
  }
}

/** Remove a mistaken row. Hard delete, with the whole row kept in the audit event. */
export async function deleteEntry(entryId: string, actor: Actor): Promise<Ok | Fail> {
  if (!isObjectIdOrHexString(entryId)) return { ok: false, error: "Entry not found" };
  const { institutionId } = actor;
  const row = (await HifzEntry.findOne({ _id: entryId, institutionId }).lean()) as unknown as (Sabaq & { _id: unknown; studentId: unknown; kind: string; mistakes?: number; rating?: string }) | null;
  if (!row || !(await scopedStudent(actor, String(row.studentId)))) return { ok: false, error: "Entry not found" };
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const res = await HifzEntry.deleteOne({ _id: entryId, institutionId }, opts);
    if (res.deletedCount === 0) return;
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "HIFZ_ENTRY_DELETED", entityType: "HifzEntry", entityId: entryId, metadata: { studentId: String(row.studentId), date: row.date, kind: row.kind, para: row.para, fromPage: row.fromPage, toPage: row.toPage, mistakes: row.mistakes ?? null, rating: row.rating ?? null } }], opts);
  });
  return { ok: true };
}

const lean = <T,>(q: unknown) => q as Promise<T>;

/** One student's register: progress, today's Sabqi and Manzil, and the latest rows. Null when out of scope. */
export async function getStudentHifz(actor: Actor, studentId: string) {
  const student = await scopedStudent(actor, studentId);
  if (!student) return null;
  const { institutionId } = actor;
  const today = todayInDhaka();
  const [settings, weekendDays, holidays, sabaq, recent] = await Promise.all([
    hifzSettings(institutionId),
    closedWeekdays(institutionId),
    listHolidayRanges(institutionId),
    lean<Sabaq[]>(HifzEntry.find({ institutionId, studentId, kind: "SABAQ" }, "date para fromPage toPage").limit(3000).lean()),
    lean<Array<{ _id: unknown; date: string; kind: string; para: number; fromPage: number; toPage: number; mistakes?: number; rating?: string; note?: string }>>(
      HifzEntry.find({ institutionId, studentId }).sort({ date: -1, createdAt: -1 }).limit(40).lean(),
    ),
  ]);
  return {
    student: { id: String(student._id), name: nameOf(student), number: student.studentNumber },
    settings,
    today,
    progress: hifzProgress(sabaq, settings.pagesPerPara),
    sabqi: sabqiPlan(sabaq, today, settings.sabqiDays),
    manzil: manzilPlan(sabaq, today, settings, weekendDays, holidays),
    recent: recent.map((r) => ({ id: String(r._id), date: r.date, kind: r.kind, para: r.para, fromPage: r.fromPage, toPage: r.toPage, mistakes: r.mistakes ?? null, rating: r.rating ?? "", note: r.note ?? "" })),
  };
}

/** A section's roster with each student's progress and what was recorded today. Null when out of scope. */
export async function listSectionHifz(actor: Actor, sectionId: string) {
  if (!isObjectIdOrHexString(sectionId)) return null;
  const { institutionId } = actor;
  if (!can(actor.role, "hifz:any-section")) {
    const scope = await studentScope(actor);
    if (scope && !scope.includes(sectionId)) return null;
  }
  if (!(await Section.exists({ _id: sectionId, institutionId }))) return null;
  const students = (await Student.find({ institutionId, sectionId, status: "ACTIVE" }).sort({ studentNumber: 1 }).limit(300).lean()) as unknown as StudentDoc[];
  const ids = students.map((s) => s._id);
  const today = todayInDhaka();
  const settings = await hifzSettings(institutionId);
  const rows = ids.length ? await lean<Array<Sabaq & { studentId: unknown }>>(HifzEntry.find({ institutionId, studentId: { $in: ids }, kind: "SABAQ" }, "studentId date para fromPage toPage").limit(60000).lean()) : [];
  const todays = ids.length ? await lean<Array<{ studentId: unknown; kind: string }>>(HifzEntry.find({ institutionId, studentId: { $in: ids }, date: today }, "studentId kind").lean()) : [];
  const byStudent = new Map<string, Sabaq[]>();
  for (const r of rows) byStudent.set(String(r.studentId), [...(byStudent.get(String(r.studentId)) ?? []), r]);
  const doneToday = new Map<string, Set<string>>();
  for (const t of todays) doneToday.set(String(t.studentId), (doneToday.get(String(t.studentId)) ?? new Set()).add(t.kind));
  return {
    today,
    settings,
    students: students.map((s) => {
      const p = hifzProgress(byStudent.get(String(s._id)) ?? [], settings.pagesPerPara);
      return { id: String(s._id), name: nameOf(s), number: s.studentNumber, pages: p.pagesMemorized, parasDone: p.completedParas.length, last: p.last, today: [...(doneToday.get(String(s._id)) ?? [])] };
    }),
  };
}
