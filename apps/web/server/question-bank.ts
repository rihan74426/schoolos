import "server-only";
import { createHash } from "node:crypto";
import { isObjectIdOrHexString } from "mongoose";
import type { ClientSession } from "mongoose";
import { can, paperItemSchema, QUESTION_KINDS, stripMarkup } from "@schoolos/core";
import { AuditEvent, Question, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { loadScoped, mayWrite } from "./papers";

type Fail = { ok: false; error: string };
type Kind = (typeof QUESTION_KINDS)[number];
type QRow = { _id: unknown; kind: Kind; lang: "bn" | "en" | "ar"; item: ReturnType<typeof paperItemSchema.parse>; usedCount: number };

// Formatting marks (**bold**, ++underline++) do not make a different question.
const norm = (s: string) => stripMarkup(s).replace(/\s+/g, " ").trim().toLowerCase();
export const questionHash = (kind: string, item: { text: string; options?: string[] }) =>
  createHash("sha256").update([kind, norm(item.text), ...(item.options ?? []).map(norm)].join("\u0001")).digest("hex");

/** Copy every question of an APPROVED paper into the bank (once each). Only reviewed questions enter the bank. */
export async function saveToBank(actor: Actor, paperId: string): Promise<Fail | { ok: true; added: number; existing: number }> {
  const p = await loadScoped(actor, paperId);
  if (!p || !(await mayWrite(actor, p.gradeLevelId, p.subjectId))) return { ok: false, error: "Paper not found" };
  if (p.status !== "APPROVED") return { ok: false, error: "Only an approved paper can be added to the bank" };
  const { institutionId } = actor;
  const rows = p.content.sections.flatMap((s) => s.items.map((item) => ({ kind: s.kind, item })));
  if (!rows.length) return { ok: false, error: "The paper has no questions" };
  const run = () => withOptionalTransaction(async (txn: ClientSession | null) => {
    let added = 0;
    for (const { kind, item } of rows) {
      // Marks belong to the paper's section, not to the question.
      const { marks: _m, ...clean } = item;
      void _m;
      const r = await Question.updateOne(
        { institutionId, gradeLevelId: p.gradeLevelId, subjectId: p.subjectId, kind, hash: questionHash(kind, item) },
        { $setOnInsert: { lang: p.content.lang, item: clean, status: "ACTIVE", sourcePaperId: p._id, addedByMembershipId: actor.membershipId } },
        { upsert: true, ...(txn ? { session: txn } : {}) },
      );
      if (r.upsertedCount) added += 1;
    }
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "QUESTION_BANKED", entityType: "Paper", entityId: String(p._id), metadata: { added, existing: rows.length - added } }], txn ? { session: txn } : {});
    return { ok: true as const, added, existing: rows.length - added };
  });
  // A parallel save of the same question can lose the unique-index race (E11000); the retry then finds it already banked.
  try { return await run(); } catch (e) {
    if ((e as { code?: number }).code === 11000) return run();
    throw e;
  }
}

/** Active bank questions for one class and subject, only if the actor may write papers for it. */
export async function listBank(actor: Actor, q: { gradeLevelId: string; subjectId: string; kind?: string; search?: string }) {
  if (!isObjectIdOrHexString(q.gradeLevelId) || !isObjectIdOrHexString(q.subjectId)) return [];
  if (!(await mayWrite(actor, q.gradeLevelId, q.subjectId))) return [];
  const kind = (QUESTION_KINDS as readonly string[]).includes(q.kind ?? "") ? q.kind : undefined;
  const rows = (await Question.find({ institutionId: actor.institutionId, gradeLevelId: q.gradeLevelId, subjectId: q.subjectId, status: "ACTIVE", ...(kind ? { kind } : {}) }).sort({ createdAt: -1 }).limit(300).lean()) as unknown as QRow[];
  const needle = q.search ? norm(q.search) : "";
  return rows.filter((r) => !needle || norm(r.item.text).includes(needle)).map((r) => ({ id: String(r._id), kind: r.kind, lang: r.lang, item: r.item }));
}

export async function archiveQuestion(actor: Actor, id: string): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "papers:approve") || !isObjectIdOrHexString(id)) return { ok: false, error: "Question not found" };
  return withOptionalTransaction(async (txn: ClientSession | null) => {
    const r = await Question.updateOne({ _id: id, institutionId: actor.institutionId, status: "ACTIVE" }, { $set: { status: "ARCHIVED" } }, txn ? { session: txn } : {});
    if (r.modifiedCount === 0) return { ok: false as const, error: "Question not found" };
    await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action: "QUESTION_ARCHIVED", entityType: "Question", entityId: id, metadata: {} }], txn ? { session: txn } : {});
    return { ok: true as const };
  });
}
