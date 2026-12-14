import "server-only";
import { aiRemakeOutputSchema, aiRemakeRequestSchema, mergeRemade } from "@schoolos/core";
import { AiUsage, AuditEvent } from "@schoolos/db";
import type { Actor } from "./auth";
import { getProvider, monthlyRequestLimit } from "./ai/provider";
import { loadScoped, mayWrite } from "./papers";

type Item = ReturnType<typeof aiRemakeRequestSchema.parse>["item"];
const period = () => new Date().toISOString().slice(0, 7);

async function reserve(institutionId: unknown): Promise<boolean> {
  const limit = monthlyRequestLimit();
  if (limit <= 0) return false;
  try {
    return !!(await AiUsage.findOneAndUpdate({ institutionId, period: period(), requests: { $lt: limit } }, { $inc: { requests: 1 } }, { upsert: true, new: true }));
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return false; // at the limit the guarded upsert hits the unique index
    throw e;
  }
}
const release = (institutionId: unknown) => AiUsage.updateOne({ institutionId, period: period(), requests: { $gt: 0 } }, { $inc: { requests: -1 } });

/**
 * Suggest a rewrite of one question. Read-only: the paper is never changed here. The suggestion goes back to the editor,
 * where the teacher replaces the question and saves the draft like any other edit. The audit log holds no question text.
 */
export async function suggestRemake(actor: Actor, input: unknown): Promise<{ ok: true; item: Item } | { ok: false; error: string }> {
  const parsed = aiRemakeRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  const { paperId, kind, item, mode, lang, note } = parsed.data;
  const paper = await loadScoped(actor, paperId);
  if (!paper || paper.status !== "DRAFT" || !(await mayWrite(actor, paper.gradeLevelId, paper.subjectId))) return { ok: false, error: "Paper not found" };
  const any = getProvider();
  if (!any) return { ok: false, error: "AI is not set up yet" };
  // Exam questions go only to providers that keep nothing. Free tiers are skipped here even when they are first in the list.
  const provider = any.zeroRetention ? any : any.examOnly?.() ?? null;
  if (!provider) return { ok: false, error: "This AI provider is not approved for exam questions" };
  if (!(await reserve(actor.institutionId))) return { ok: false, error: "This month's AI limit is used up" };
  let result;
  try {
    result = await provider.remakeItem({ kind, mode, lang: lang as "en" | "bn" | "ar", text: item.text, options: item.options, parts: item.parts.map((p) => p.text), ...(note ? { note } : {}) }, (raw) => aiRemakeOutputSchema.safeParse(raw).success);
  } catch {
    await release(actor.institutionId);
    return { ok: false, error: "The AI provider failed. Try again later." };
  }
  const out = aiRemakeOutputSchema.safeParse(result.raw);
  const merged = (out.success ? mergeRemade(kind, item, out.data) : null) as { ok: true; item: Item } | { ok: false; issues: string[] } | null;
  if (!out.success || !merged?.ok) {
    await release(actor.institutionId);
    return { ok: false, error: merged && !merged.ok ? merged.issues[0] ?? "The AI answer was not usable" : "The AI answer was not usable. Try again." };
  }
  await AiUsage.updateOne({ institutionId: actor.institutionId, period: period() }, { $inc: { costMicros: result.costMicros } });
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action: "AI_ITEM_SUGGESTED", entityType: "Paper", entityId: paperId, metadata: { kind, mode, provider: result.provider ?? provider.name, model: result.model, ...(result.failed?.length ? { fallbackFrom: result.failed } : {}) } }]);
  return { ok: true, item: merged.item as Item };
}
