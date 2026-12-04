import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import type { ClientSession } from "mongoose";
import { bookInputSchema, planSyllabus, syllabusInputSchema, weeksBetween } from "@schoolos/core";
import { AcademicYear, AuditEvent, Book, ClassSubject, GradeLevel, Subject, Syllabus, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";

type Fail = { ok: false; error: string };
type Ok = { ok: true };
const isDup = (e: unknown) => (e as { code?: number }).code === 11000;

async function audit(actor: Actor, action: string, entityType: string, entityId: unknown, metadata: Record<string, unknown>, txn: ClientSession | null) {
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action, entityType, entityId: String(entityId), metadata }], txn ? { session: txn } : {});
}

/** Subject must be active and mapped to the class (ClassSubject); the class must exist. No foreign keys in Mongo. */
async function checkClassSubject(institutionId: unknown, gradeLevelId: string, subjectId: string): Promise<string | null> {
  const [level, subject, mapped] = await Promise.all([
    GradeLevel.exists({ _id: gradeLevelId, institutionId }),
    Subject.exists({ _id: subjectId, institutionId, status: "ACTIVE" }),
    ClassSubject.exists({ institutionId, gradeLevelId, subjectId }),
  ]);
  if (!level) return "Class not found";
  if (!subject) return "Subject not found";
  if (!mapped) return "That subject is not set up for this class";
  return null;
}

export async function createBook(input: unknown, actor: Actor): Promise<Ok | Fail> {
  const parsed = bookInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid book" };
  const { institutionId } = actor;
  const bad = await checkClassSubject(institutionId, parsed.data.gradeLevelId, parsed.data.subjectId);
  if (bad) return { ok: false, error: bad };
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const [row] = await Book.create([{ institutionId, ...parsed.data }], txn ? { session: txn } : {});
      await audit(actor, "BOOK_ADDED", "Book", row._id, { title: parsed.data.title, gradeLevelId: parsed.data.gradeLevelId, subjectId: parsed.data.subjectId }, txn);
    });
    return { ok: true };
  } catch (e) {
    if (isDup(e)) return { ok: false, error: "That book is already listed" };
    throw e;
  }
}

export async function listBooks(institutionId: unknown, gradeLevelId: string, subjectId: string) {
  if (!isObjectIdOrHexString(gradeLevelId) || !isObjectIdOrHexString(subjectId)) return [];
  const rows = (await Book.find({ institutionId, gradeLevelId, subjectId }).sort({ title: 1 }).lean()) as unknown as Array<{ _id: unknown; title: string; author?: string }>;
  return rows.map((b) => ({ id: String(b._id), title: b.title, author: b.author ?? "" }));
}

type Chapter = { title: string; periods: number; marks?: number };
type Saved = { _id: unknown; bookId?: unknown; startsOn: string; endsOn: string; periodsPerWeek: number; nonTeachingWeeks?: number; totalMarks?: number; chapters: Chapter[] };

export async function saveSyllabus(input: unknown, actor: Actor): Promise<Ok | Fail> {
  const parsed = syllabusInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid syllabus" };
  const { gradeLevelId, subjectId, bookId, ...rest } = parsed.data;
  const { institutionId } = actor;
  const year = (await AcademicYear.findOne({ institutionId, isCurrent: true }).lean()) as unknown as { _id: unknown; startsOn: string; endsOn: string } | null;
  if (!year) return { ok: false, error: "Set a current academic year first" };
  if (rest.startsOn < year.startsOn || rest.endsOn > year.endsOn) return { ok: false, error: `Dates must fall inside the academic year (${year.startsOn} to ${year.endsOn})` };
  const bad = await checkClassSubject(institutionId, gradeLevelId, subjectId);
  if (bad) return { ok: false, error: bad };
  if (bookId && !(await Book.exists({ _id: bookId, institutionId, gradeLevelId, subjectId }))) return { ok: false, error: "Book not found for this class and subject" };
  const key = { institutionId, academicYearId: year._id, gradeLevelId, subjectId };
  const fields = { startsOn: rest.startsOn, endsOn: rest.endsOn, periodsPerWeek: rest.periodsPerWeek, nonTeachingWeeks: rest.nonTeachingWeeks, chapters: rest.chapters };
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      const before = (await Syllabus.findOneAndUpdate(
        key,
        { $set: { ...fields, ...(bookId ? { bookId } : {}), ...(rest.totalMarks ? { totalMarks: rest.totalMarks } : {}) }, $unset: { ...(bookId ? {} : { bookId: "" }), ...(rest.totalMarks ? {} : { totalMarks: "" }) } },
        { upsert: true, new: false, ...opts },
      ).lean()) as unknown as Saved | null;
      await audit(actor, "SYLLABUS_SAVED", "Syllabus", `${gradeLevelId}:${subjectId}`, {
        gradeLevelId, subjectId,
        before: before ? { chapters: before.chapters.length, periods: before.chapters.reduce((a, c) => a + c.periods, 0), periodsPerWeek: before.periodsPerWeek } : null,
        after: { chapters: rest.chapters.length, periods: rest.chapters.reduce((a, c) => a + c.periods, 0), periodsPerWeek: rest.periodsPerWeek },
      }, txn);
    });
    return { ok: true };
  } catch (e) {
    if (isDup(e)) return { ok: false, error: "Someone just saved this syllabus. Reload and try again." };
    throw e;
  }
}

/** The saved syllabus for the current year plus its computed weekly plan. */
export async function getSyllabusPlan(institutionId: unknown, gradeLevelId: string, subjectId: string) {
  if (!isObjectIdOrHexString(gradeLevelId) || !isObjectIdOrHexString(subjectId)) return null;
  const year = (await AcademicYear.findOne({ institutionId, isCurrent: true }).lean()) as unknown as { _id: unknown } | null;
  if (!year) return null;
  const s = (await Syllabus.findOne({ institutionId, academicYearId: year._id, gradeLevelId, subjectId }).lean()) as unknown as Saved | null;
  if (!s) return null;
  const plan = planSyllabus({ chapters: s.chapters, weeks: weeksBetween(s.startsOn, s.endsOn), periodsPerWeek: s.periodsPerWeek, totalMarks: s.totalMarks, nonTeachingWeeks: s.nonTeachingWeeks ?? 0 });
  return { startsOn: s.startsOn, endsOn: s.endsOn, periodsPerWeek: s.periodsPerWeek, nonTeachingWeeks: s.nonTeachingWeeks ?? 0, totalMarks: s.totalMarks ?? null, bookId: s.bookId ? String(s.bookId) : "", plan };
}
