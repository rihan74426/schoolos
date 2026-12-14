import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import { aiSyllabusOutputSchema, aiSyllabusRequestSchema, checkSyllabusDraft, syllabusInputSchema, weeksBetween } from "@schoolos/core";
import { AiDraft, AiUsage, AuditEvent, Book, ClassSubject, GradeLevel, Subject } from "@schoolos/db";
import type { Actor } from "./auth";
import { getProvider, monthlyRequestLimit } from "./ai/provider";
import { saveSyllabus } from "./syllabus";

type Fail = { ok: false; error: string };
type Row = { _id: unknown; status: string; gradeLevelId: unknown; subjectId: unknown; bookId?: unknown; chapters: Array<{ title: string; periods: number }>; provider: string; createdAt: Date };
const period = () => new Date().toISOString().slice(0, 7);
const isDup = (e: unknown) => (e as { code?: number }).code === 11000;

async function audit(actor: Actor, action: string, id: unknown, metadata: Record<string, unknown>) {
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action, entityType: "AiDraft", entityId: String(id), metadata }]);
}

/** Reserve one request before calling the provider. Upsert with a guard: at the limit the upsert hits the unique index. */
async function reserve(institutionId: unknown): Promise<boolean> {
  const limit = monthlyRequestLimit();
  if (limit <= 0) return false;
  try {
    const r = await AiUsage.findOneAndUpdate({ institutionId, period: period(), requests: { $lt: limit } }, { $inc: { requests: 1 } }, { upsert: true, new: true });
    return !!r;
  } catch (e) {
    if (isDup(e)) return false;
    throw e;
  }
}
const release = (institutionId: unknown) => AiUsage.updateOne({ institutionId, period: period(), requests: { $gt: 0 } }, { $inc: { requests: -1 } });

export async function requestSyllabusDraft(input: unknown, actor: Actor): Promise<{ ok: true; draftId: string } | Fail> {
  const parsed = aiSyllabusRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  const { institutionId } = actor;
  const { gradeLevelId, subjectId, bookId, chapterCount, language, note } = parsed.data;
  const provider = getProvider();
  if (!provider) return { ok: false, error: "AI is not set up yet" };
  const [level, subject, mapped, book] = await Promise.all([
    GradeLevel.findOne({ _id: gradeLevelId, institutionId }).lean() as Promise<{ name: string } | null>,
    Subject.findOne({ _id: subjectId, institutionId, status: "ACTIVE" }).lean() as Promise<{ name: string } | null>,
    ClassSubject.exists({ institutionId, gradeLevelId, subjectId }),
    bookId ? (Book.findOne({ _id: bookId, institutionId, gradeLevelId, subjectId }).lean() as Promise<{ title: string } | null>) : Promise.resolve(null),
  ]);
  if (!level) return { ok: false, error: "Class not found" };
  if (!subject) return { ok: false, error: "Subject not found" };
  if (!mapped) return { ok: false, error: "That subject is not set up for this class" };
  if (bookId && !book) return { ok: false, error: "Book not found for this class and subject" };
  if (!(await reserve(institutionId))) return { ok: false, error: "This month's AI limit is used up" };
  let result;
  try {
    result = await provider.draftSyllabus({ className: level.name, subjectName: subject.name, ...(book ? { bookTitle: book.title } : {}), chapterCount, language, ...(note ? { note } : {}) }, (raw) => aiSyllabusOutputSchema.safeParse(raw).success);
  } catch {
    await release(institutionId);
    return { ok: false, error: "The AI provider failed. Try again later." };
  }
  const out = aiSyllabusOutputSchema.safeParse(result.raw);
  if (!out.success) {
    await release(institutionId);
    return { ok: false, error: "The AI answer was not usable. Try again." };
  }
  await AiUsage.updateOne({ institutionId, period: period() }, { $inc: { costMicros: result.costMicros } });
  const [row] = await AiDraft.create([{ institutionId, kind: "SYLLABUS", gradeLevelId, subjectId, ...(bookId ? { bookId } : {}), chapters: out.data.chapters, provider: result.provider ?? provider.name, model: result.model, costMicros: result.costMicros, createdByMembershipId: actor.membershipId }]);
  await audit(actor, "AI_DRAFT_CREATED", row._id, { kind: "SYLLABUS", provider: result.provider ?? provider.name, model: result.model, chapters: out.data.chapters.length, ...(result.failed?.length ? { fallbackFrom: result.failed } : {}) });
  return { ok: true, draftId: String(row._id) };
}

/** Pending syllabus drafts for one class and subject. */
export async function listSyllabusDrafts(institutionId: unknown, gradeLevelId: string, subjectId: string) {
  if (!isObjectIdOrHexString(gradeLevelId) || !isObjectIdOrHexString(subjectId)) return [];
  const rows = (await AiDraft.find({ institutionId, kind: "SYLLABUS", status: "DRAFT", gradeLevelId, subjectId }).sort({ createdAt: -1 }).limit(5).lean()) as unknown as Row[];
  return rows.map((r) => ({ id: String(r._id), provider: r.provider, chapters: r.chapters, bookId: r.bookId ? String(r.bookId) : "" }));
}

/** Human approval: claim the draft once, then save through the normal syllabus service with the human's edits. */
export async function approveSyllabusDraft(draftId: unknown, input: unknown, actor: Actor): Promise<{ ok: true } | Fail> {
  if (typeof draftId !== "string" || !isObjectIdOrHexString(draftId)) return { ok: false, error: "Draft not found" };
  const parsed = syllabusInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid syllabus" };
  const { institutionId } = actor;
  const claimed = (await AiDraft.findOneAndUpdate(
    { _id: draftId, institutionId, kind: "SYLLABUS", status: "DRAFT", gradeLevelId: parsed.data.gradeLevelId, subjectId: parsed.data.subjectId },
    { $set: { status: "APPROVED", decidedByMembershipId: actor.membershipId, decidedAt: new Date() } },
    { new: false },
  ).lean()) as unknown as Row | null;
  if (!claimed) return { ok: false, error: "Draft not found or already decided" };
  const check = checkSyllabusDraft(parsed.data.chapters, { weeks: weeksBetween(parsed.data.startsOn, parsed.data.endsOn), periodsPerWeek: parsed.data.periodsPerWeek, nonTeachingWeeks: parsed.data.nonTeachingWeeks });
  const saved = await saveSyllabus(parsed.data, actor);
  if (!saved.ok) {
    await AiDraft.updateOne({ _id: draftId, institutionId, status: "APPROVED" }, { $set: { status: "DRAFT" }, $unset: { decidedByMembershipId: "", decidedAt: "" } });
    return saved;
  }
  const edited = JSON.stringify(claimed.chapters.map((c) => [c.title, c.periods])) !== JSON.stringify(parsed.data.chapters.map((c) => [c.title, c.periods]));
  await audit(actor, "AI_DRAFT_APPROVED", draftId, { kind: "SYLLABUS", edited, fitWarnings: check.issues.length });
  return { ok: true };
}

export async function rejectSyllabusDraft(draftId: unknown, actor: Actor): Promise<{ ok: true } | Fail> {
  if (typeof draftId !== "string" || !isObjectIdOrHexString(draftId)) return { ok: false, error: "Draft not found" };
  const r = await AiDraft.updateOne({ _id: draftId, institutionId: actor.institutionId, status: "DRAFT" }, { $set: { status: "REJECTED", decidedByMembershipId: actor.membershipId, decidedAt: new Date() } });
  if (r.modifiedCount !== 1) return { ok: false, error: "Draft not found or already decided" };
  await audit(actor, "AI_DRAFT_REJECTED", draftId, { kind: "SYLLABUS" });
  return { ok: true };
}
