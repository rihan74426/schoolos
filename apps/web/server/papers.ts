import "server-only";
import { createHash } from "node:crypto";
import { isObjectIdOrHexString } from "mongoose";
import type { ClientSession } from "mongoose";
import { can, checkPaper, paperContentSchema, PAPER_LANGS, PAPER_LAYOUTS, patternContent, suggestPattern } from "@schoolos/core";
import { AuditEvent, GradeLevel, Institution, Paper, PaperTemplate, Section, Subject, TeachingAssignment, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import type { PaperChoices } from "@/lib/paper-choices";
import { resolveLogo } from "./logo";
import { renderPaper, type PaperDoc } from "./pdf/paper";

type Fail = { ok: false; error: string };
type PaperRow = {
  _id: unknown; gradeLevelId: unknown; subjectId: unknown; examId?: unknown; content: ReturnType<typeof paperContentSchema.parse>;
  status: "DRAFT" | "REVIEW" | "APPROVED"; version: number; createdByMembershipId: unknown; returnReason?: string; approvedHash?: string; updatedAt?: Date;
};

const anySubject = (actor: Actor) => can(actor.role, "papers:any-subject");

/** Can this actor write papers for this class and subject? Teachers need an active assignment for it. */
export async function mayWrite(actor: Actor, gradeLevelId: unknown, subjectId: unknown): Promise<boolean> {
  if (!can(actor.role, "papers:write")) return false;
  if (anySubject(actor)) return true;
  const sections = (await Section.find({ institutionId: actor.institutionId, gradeLevelId }, "_id").lean()) as unknown as Array<{ _id: unknown }>;
  if (!sections.length) return false;
  return Boolean(await TeachingAssignment.exists({ institutionId: actor.institutionId, membershipId: actor.membershipId, subjectId, status: "ACTIVE", sectionId: { $in: sections.map((s) => s._id) } }));
}

/** A paper this actor may see: any-subject roles see all, others only what they wrote. Else null (not found). */
export async function loadScoped(actor: Actor, id: string): Promise<PaperRow | null> {
  if (!can(actor.role, "papers:read") || !isObjectIdOrHexString(id)) return null;
  const p = (await Paper.findOne({ _id: id, institutionId: actor.institutionId }).lean()) as unknown as PaperRow | null;
  if (!p) return null;
  return anySubject(actor) || String(p.createdByMembershipId) === String(actor.membershipId) ? p : null;
}

async function audit(actor: Actor, action: string, id: unknown, metadata: Record<string, unknown>, txn: ClientSession | null) {
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action, entityType: "Paper", entityId: String(id), metadata }], txn ? { session: txn } : {});
}

async function names(institutionId: unknown, rows: Array<{ gradeLevelId: unknown; subjectId: unknown }>) {
  if (!rows.length) return { level: new Map<string, string>(), subject: new Map<string, string>() };
  const [levels, subjects] = await Promise.all([
    GradeLevel.find({ institutionId, _id: { $in: [...new Set(rows.map((r) => String(r.gradeLevelId)))] } }, "name").lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
    Subject.find({ institutionId, _id: { $in: [...new Set(rows.map((r) => String(r.subjectId)))] } }, "name").lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
  ]);
  return { level: new Map(levels.map((l) => [String(l._id), l.name])), subject: new Map(subjects.map((s) => [String(s._id), s.name])) };
}

export async function listPapers(actor: Actor) {
  if (!can(actor.role, "papers:read")) return [];
  const rows = (await Paper.find({ institutionId: actor.institutionId, ...(anySubject(actor) ? {} : { createdByMembershipId: actor.membershipId }) }, "gradeLevelId subjectId status updatedAt content.lang content.layout content.header.examName content.fullMarks").sort({ updatedAt: -1 }).limit(200).lean()) as unknown as PaperRow[];
  const n = await names(actor.institutionId, rows);
  return rows.map((p) => ({
    id: String(p._id), status: p.status, lang: p.content.lang, layout: p.content.layout, examName: p.content.header.examName, fullMarks: p.content.fullMarks,
    className: n.level.get(String(p.gradeLevelId)) ?? "", subjectName: n.subject.get(String(p.subjectId)) ?? "", updatedAt: p.updatedAt ?? null,
  }));
}

export async function getPaper(actor: Actor, id: string) {
  const p = await loadScoped(actor, id);
  if (!p) return null;
  const n = await names(actor.institutionId, [p]);
  const writable = (p.status === "DRAFT") && (await mayWrite(actor, p.gradeLevelId, p.subjectId));
  return { paper: p, className: n.level.get(String(p.gradeLevelId)) ?? "", subjectName: n.subject.get(String(p.subjectId)) ?? "", check: checkPaper(p.content), writable };
}

export async function createPaper(actor: Actor, input: { gradeLevelId: string; subjectId: string; lang: string; layout: string; examName: string; durationMinutes: number; fullMarks: number; templateId?: string; patternId?: string }): Promise<Fail | { ok: true; id: string }> {
  const { institutionId } = actor;
  if (!isObjectIdOrHexString(input.gradeLevelId) || !isObjectIdOrHexString(input.subjectId)) return { ok: false, error: "Choose a class and a subject" };
  if (!(PAPER_LANGS as string[]).includes(input.lang) || !(PAPER_LAYOUTS as string[]).includes(input.layout)) return { ok: false, error: "Invalid language or layout" };
  const [level, subject, inst] = await Promise.all([
    GradeLevel.findOne({ _id: input.gradeLevelId, institutionId }, "name").lean() as unknown as Promise<{ name: string } | null>,
    Subject.findOne({ _id: input.subjectId, institutionId }, "name").lean() as unknown as Promise<{ name: string } | null>,
    Institution.findOne({ _id: institutionId }).select("name").lean() as unknown as Promise<{ name?: string } | null>,
  ]);
  if (!level || !subject) return { ok: false, error: "Class or subject not found" };
  if (!(await mayWrite(actor, input.gradeLevelId, input.subjectId))) return { ok: false, error: "You can write papers only for subjects you teach in that class" };
  let base: { lang: string; layout: string; durationMinutes: number; fullMarks: number; showPartMarks?: boolean; sections: unknown[] } = { lang: input.lang, layout: input.layout, durationMinutes: input.durationMinutes, fullMarks: input.fullMarks, sections: [] };
  if (input.templateId) {
    if (!isObjectIdOrHexString(input.templateId)) return { ok: false, error: "Template not found" };
    const t = (await PaperTemplate.findOne({ _id: input.templateId, institutionId, status: "ACTIVE" }).lean()) as unknown as { structure: typeof base } | null;
    if (!t) return { ok: false, error: "Template not found" };
    base = t.structure; // the school's structure wins over the form's language, layout, time and marks
  } else if (input.patternId) {
    // A built-in pattern is a skeleton (empty questions); the school's own template, when chosen, wins over it.
    const pc = patternContent(input.patternId === "auto" ? suggestPattern(level.name, subject.name) : input.patternId);
    if (!pc) return { ok: false, error: "Pattern not found" };
    base = { ...pc, durationMinutes: input.durationMinutes };
  }
  const content = paperContentSchema.safeParse({
    ...base, header: { schoolName: inst?.name ?? "", examName: input.examName, className: level.name, subjectName: subject.name },
  });
  if (!content.success) return { ok: false, error: content.error.issues[0]?.message ?? "Invalid paper" };
  return withOptionalTransaction(async (txn: ClientSession | null) => {
    const [row] = await Paper.create([{ institutionId, gradeLevelId: input.gradeLevelId, subjectId: input.subjectId, content: content.data, createdByMembershipId: actor.membershipId }], txn ? { session: txn } : {});
    await audit(actor, "PAPER_CREATED", row._id, { class: level.name, subject: subject.name }, txn);
    return { ok: true as const, id: String(row._id) };
  });
}

/** Replace the paper's content while it is a DRAFT. Fails if someone saved in between (version) or it moved on. */
export async function savePaper(actor: Actor, id: string, expectedVersion: number, body: unknown): Promise<Fail | { ok: true; version: number }> {
  const p = await loadScoped(actor, id);
  if (!p || !(await mayWrite(actor, p.gradeLevelId, p.subjectId))) return { ok: false, error: "Paper not found" };
  const parsed = paperContentSchema.safeParse(body);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid paper" };
  const r = await Paper.updateOne({ _id: id, institutionId: actor.institutionId, status: "DRAFT", version: expectedVersion }, { $set: { content: parsed.data }, $inc: { version: 1 } });
  if (r.modifiedCount === 0) return { ok: false, error: "This paper changed or is no longer a draft. Reload and try again." };
  return { ok: true, version: expectedVersion + 1 };
}

type Move = { from: "DRAFT" | "REVIEW" | "APPROVED"; to: "DRAFT" | "REVIEW" | "APPROVED"; action: string; set?: Record<string, unknown> };
async function move(actor: Actor, p: PaperRow, m: Move, metadata: Record<string, unknown> = {}): Promise<Fail | { ok: true }> {
  return withOptionalTransaction(async (txn: ClientSession | null) => {
    const r = await Paper.updateOne({ _id: p._id, institutionId: actor.institutionId, status: m.from, version: p.version }, { $set: { status: m.to, ...(m.set ?? {}) }, $inc: { version: 1 } }, txn ? { session: txn } : {});
    if (r.modifiedCount === 0) return { ok: false as const, error: "This paper changed. Reload and try again." };
    await audit(actor, m.action, p._id, { from: m.from, to: m.to, ...metadata }, txn);
    return { ok: true as const };
  });
}

export async function submitPaper(actor: Actor, id: string): Promise<Fail | { ok: true }> {
  const p = await loadScoped(actor, id);
  if (!p || !(await mayWrite(actor, p.gradeLevelId, p.subjectId))) return { ok: false, error: "Paper not found" };
  const c = checkPaper(p.content);
  if (!c.ok) return { ok: false, error: c.issues.slice(0, 3).join("; ") };
  return move(actor, p, { from: "DRAFT", to: "REVIEW", action: "PAPER_SUBMITTED", set: { submittedAt: new Date(), returnReason: undefined } }, { total: c.total });
}

/** sha256 of the paper content with sorted keys, so the same paper always gives the same hash. */
function contentHash(content: unknown): string {
  const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v;
  return createHash("sha256").update(JSON.stringify(canon(content))).digest("hex");
}

export async function approvePaper(actor: Actor, id: string): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "papers:approve")) return { ok: false, error: "Your role cannot approve papers" };
  const p = await loadScoped(actor, id);
  if (!p) return { ok: false, error: "Paper not found" };
  const c = checkPaper(p.content);
  if (!c.ok) return { ok: false, error: c.issues.slice(0, 3).join("; ") };
  // Four eyes: the author may not approve their own paper, except OWNER/ADMIN (a one-person school), which is audited.
  const self = String(p.createdByMembershipId) === String(actor.membershipId);
  if (self && actor.role !== "OWNER" && actor.role !== "ADMIN") return { ok: false, error: "Another approver must approve your own paper" };
  return move(actor, p, { from: "REVIEW", to: "APPROVED", action: "PAPER_APPROVED", set: { approvedByMembershipId: actor.membershipId, approvedAt: new Date(), approvedHash: contentHash(p.content) } }, { total: c.total, contentHash: contentHash(p.content), ...(self ? { selfApproved: true } : {}) });
}

/** Back to DRAFT with a reason: from REVIEW (returned to the writer) or from APPROVED (a correction before the exam). */
export async function returnPaper(actor: Actor, id: string, reason: string): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "papers:approve")) return { ok: false, error: "Your role cannot return papers" };
  const why = reason.trim();
  if (why.length < 5) return { ok: false, error: "Give a reason (at least 5 characters)" };
  const p = await loadScoped(actor, id);
  if (!p || p.status === "DRAFT") return { ok: false, error: "Paper not found" };
  return move(actor, p, { from: p.status, to: "DRAFT", action: p.status === "APPROVED" ? "PAPER_REOPENED" : "PAPER_RETURNED", set: { returnReason: why, approvedAt: undefined, approvedByMembershipId: undefined, approvedHash: undefined } }, { reason: why });
}

/** A new DRAFT copy of any paper the actor can see (e.g. last year's), owned by the actor. */
export async function clonePaper(actor: Actor, id: string): Promise<Fail | { ok: true; id: string }> {
  const p = await loadScoped(actor, id);
  if (!p || !(await mayWrite(actor, p.gradeLevelId, p.subjectId))) return { ok: false, error: "Paper not found" };
  return withOptionalTransaction(async (txn: ClientSession | null) => {
    const [row] = await Paper.create([{ institutionId: actor.institutionId, gradeLevelId: p.gradeLevelId, subjectId: p.subjectId, content: p.content, createdByMembershipId: actor.membershipId }], txn ? { session: txn } : {});
    await audit(actor, "PAPER_CLONED", row._id, { from: String(p._id) }, txn);
    return { ok: true as const, id: String(row._id) };
  });
}

export async function deletePaper(actor: Actor, id: string): Promise<Fail | { ok: true }> {
  const p = await loadScoped(actor, id);
  if (!p || !(await mayWrite(actor, p.gradeLevelId, p.subjectId))) return { ok: false, error: "Paper not found" };
  return withOptionalTransaction(async (txn: ClientSession | null) => {
    const r = await Paper.deleteOne({ _id: p._id, institutionId: actor.institutionId, status: "DRAFT" }, txn ? { session: txn } : {});
    if (r.deletedCount === 0) return { ok: false as const, error: "Only a draft can be deleted" };
    await audit(actor, "PAPER_DELETED", p._id, { examName: p.content.header.examName, subject: p.content.header.subjectName }, txn);
    return { ok: true as const };
  });
}

/** PDF of an APPROVED paper. `draft: true` prints a REVIEW/DRAFT paper marked as a draft (writers and approvers only). Audited. */
export async function exportPaperPdf(actor: Actor, id: string, o: { logo?: string; draft?: boolean } = {}): Promise<Fail | { ok: true; pdf: Buffer; name: string }> {
  const p = await loadScoped(actor, id);
  if (!p) return { ok: false, error: "Paper not found" };
  const draft = p.status !== "APPROVED";
  if (draft && !o.draft) return { ok: false, error: "Only an approved paper can be printed. Open the draft preview instead." };
  const c = checkPaper(p.content);
  if (!c.ok && !draft) return { ok: false, error: "Paper no longer passes the marks check" };
  if (!draft && p.approvedHash && p.approvedHash !== contentHash(p.content)) return { ok: false, error: "This paper changed after approval. Return it to draft and approve it again." };
  const pdf = await renderPaper({ ...(p.content as unknown as Omit<PaperDoc, "draft" | "logo">), draft, logo: await resolveLogo(actor.institutionId, o.logo) });
  await AuditEvent.create({ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action: "PAPER_EXPORTED", entityType: "Paper", entityId: String(p._id), metadata: { status: p.status, draft, version: p.version } });
  return { ok: true, pdf, name: `${p.content.header.className}-${p.content.header.subjectName}`.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60) };
}

/** Same class/subject scope as mayWrite, batched rather than one permission query per pair. */
export async function paperChoices(actor: Actor): Promise<PaperChoices> {
  if (!can(actor.role, "papers:write")) return { levels: [], subjects: [] };
  const { institutionId } = actor;
  const levelsQuery = () => GradeLevel.find({ institutionId }, "name sortOrder").sort({ sortOrder: 1, name: 1 }).lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>;
  if (anySubject(actor)) {
    const [levels, subjects] = await Promise.all([
      levelsQuery(),
      Subject.find({ institutionId }, "name").sort({ name: 1 }).lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
    ]);
    return { levels: levels.map((l) => ({ id: String(l._id), name: l.name })), subjects: subjects.map((s) => ({ id: String(s._id), name: s.name, levelIds: null })) };
  }
  const [levels, assignments] = await Promise.all([
    levelsQuery(),
    TeachingAssignment.find({ institutionId, membershipId: actor.membershipId, status: "ACTIVE", subjectId: { $exists: true } }, "sectionId subjectId").lean() as unknown as Promise<Array<{ sectionId: unknown; subjectId?: unknown }>>,
  ]);
  const assigned = assignments.filter((a) => a.subjectId != null);
  if (!assigned.length) return { levels: [], subjects: [] };
  const [sections, subjects] = await Promise.all([
    Section.find({ institutionId, _id: { $in: assigned.map((a) => a.sectionId) } }, "gradeLevelId").lean() as unknown as Promise<Array<{ _id: unknown; gradeLevelId: unknown }>>,
    Subject.find({ institutionId, _id: { $in: assigned.map((a) => a.subjectId) } }, "name").sort({ name: 1 }).lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
  ]);
  const sectionLevels = new Map(sections.map((s) => [String(s._id), String(s.gradeLevelId)]));
  const validLevels = new Set(levels.map((l) => String(l._id)));
  const subjectLevels = new Map<string, Set<string>>();
  for (const a of assigned) {
    const level = sectionLevels.get(String(a.sectionId));
    if (!level || !validLevels.has(level)) continue;
    const subject = String(a.subjectId);
    const set = subjectLevels.get(subject) ?? new Set<string>();
    set.add(level);
    subjectLevels.set(subject, set);
  }
  const availableSubjects = subjects.flatMap((s) => {
    const levelIds = subjectLevels.get(String(s._id));
    return levelIds?.size ? [{ id: String(s._id), name: s.name, levelIds: [...levelIds] }] : [];
  });
  const availableLevels = new Set(availableSubjects.flatMap((s) => s.levelIds));
  return { levels: levels.filter((l) => availableLevels.has(String(l._id))).map((l) => ({ id: String(l._id), name: l.name })), subjects: availableSubjects };
}

const emptied = (c: ReturnType<typeof paperContentSchema.parse>) => ({ ...c, header: { ...c.header, examName: "", className: "", subjectName: "", schoolName: "" }, sections: c.sections.map((x) => ({ ...x, items: [] })) });

/** Save a paper's structure (no questions, no names) as a school template. Needs papers:template and access to that paper. */
export async function createTemplateFromPaper(actor: Actor, paperId: string, name: string): Promise<Fail | { ok: true; id: string }> {
  if (!can(actor.role, "papers:template")) return { ok: false, error: "Your role cannot manage paper templates" };
  const title = name.trim();
  if (title.length < 2 || title.length > 120) return { ok: false, error: "Give the template a name (2 to 120 characters)" };
  const p = await loadScoped(actor, paperId);
  if (!p) return { ok: false, error: "Paper not found" };
  const structure = paperContentSchema.safeParse(emptied(p.content));
  if (!structure.success) return { ok: false, error: "Paper structure is invalid" };
  try {
    return await withOptionalTransaction(async (txn: ClientSession | null) => {
      const [row] = await PaperTemplate.create([{ institutionId: actor.institutionId, name: title, structure: structure.data, createdByMembershipId: actor.membershipId }], txn ? { session: txn } : {});
      await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action: "PAPER_TEMPLATE_CREATED", entityType: "PaperTemplate", entityId: String(row._id), metadata: { name: title, sections: structure.data.sections.length, fullMarks: structure.data.fullMarks } }], txn ? { session: txn } : {});
      return { ok: true as const, id: String(row._id) };
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return { ok: false, error: "A template with this name already exists" };
    throw e;
  }
}

export async function listTemplates(actor: Actor) {
  if (!can(actor.role, "papers:write")) return [];
  const rows = (await PaperTemplate.find({ institutionId: actor.institutionId, status: "ACTIVE" }).sort({ name: 1 }).lean()) as unknown as Array<{ _id: unknown; name: string; structure: ReturnType<typeof paperContentSchema.parse> }>;
  return rows.map((t) => ({ id: String(t._id), name: t.name, lang: t.structure.lang, layout: t.structure.layout, fullMarks: t.structure.fullMarks, sections: t.structure.sections.length }));
}

export async function archiveTemplate(actor: Actor, id: string): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "papers:template") || !isObjectIdOrHexString(id)) return { ok: false, error: "Template not found" };
  return withOptionalTransaction(async (txn: ClientSession | null) => {
    const r = await PaperTemplate.updateOne({ _id: id, institutionId: actor.institutionId, status: "ACTIVE" }, { $set: { status: "ARCHIVED" } }, txn ? { session: txn } : {});
    if (r.modifiedCount === 0) return { ok: false as const, error: "Template not found" };
    await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action: "PAPER_TEMPLATE_ARCHIVED", entityType: "PaperTemplate", entityId: id, metadata: {} }], txn ? { session: txn } : {});
    return { ok: true as const };
  });
}
