import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import { can } from "@schoolos/core";
import { Assessment, AuditEvent, Exam, GradeLevel, Institution, Section, Student, Subject } from "@schoolos/db";
import type { Actor } from "./auth";
import { visibleSectionIds } from "./results";
import { resolveLogo } from "./logo";
import { renderAdmitCards, renderRoutine, type Paper } from "./pdf/exam-docs";

type Fail = { ok: false; error: string };
const MAX_CARDS = 600;
const fullName = (s: { firstName: string; lastName?: string }) => [s.firstName, s.lastName].filter(Boolean).join(" ");

/** Exam header + papers, scoped to the sections this actor may see (teachers: their own). Same scope for both documents. */
async function loadExam(actor: Actor, examId: string, section?: string) {
  if (!can(actor.role, "exams:read")) return { ok: false, error: "Your role cannot view exams" } as Fail;
  if (!isObjectIdOrHexString(examId)) return { ok: false, error: "Exam not found" } as Fail;
  const { institutionId } = actor;
  const exam = (await Exam.findOne({ _id: examId, institutionId }).lean()) as unknown as { _id: unknown; name: string; term?: string; gradeLevelId: unknown } | null;
  if (!exam) return { ok: false, error: "Exam not found" } as Fail;
  const visible = await visibleSectionIds(actor);
  const all = (await Assessment.find({ institutionId, examId }).lean()) as unknown as Array<{ sectionId: unknown; subjectId: unknown; maxMarks: number; date?: string }>;
  const sectionIds = [...new Set(all.map((a) => String(a.sectionId)))].filter((id) => !visible || visible.has(id));
  const [level, school, sections, subjects] = await Promise.all([
    GradeLevel.findOne({ _id: exam.gradeLevelId, institutionId }).lean() as unknown as Promise<{ name: string } | null>,
    Institution.findOne({ _id: institutionId }).select("name defaultLocale").lean() as unknown as Promise<{ name?: string; defaultLocale?: string } | null>,
    sectionIds.length ? (Section.find({ institutionId, _id: { $in: sectionIds } }).lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>) : [],
    all.length ? (Subject.find({ institutionId, _id: { $in: all.map((a) => a.subjectId) } }, "name").lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>) : [],
  ]);
  const secName = new Map(sections.map((s) => [String(s._id), s.name]));
  const subName = new Map(subjects.map((s) => [String(s._id), s.name]));
  const wanted = (id: string) => secName.has(id) && (!section || secName.get(id) === section);
  const papers = all.filter((a) => wanted(String(a.sectionId))).map((a) => ({ sectionId: String(a.sectionId), section: secName.get(String(a.sectionId)) as string, subject: subName.get(String(a.subjectId)) ?? "—", maxMarks: a.maxMarks, date: a.date ?? null }));
  if (!papers.length) return { ok: false, error: "No papers found for this exam or section" } as Fail;
  return {
    ok: true as const,
    head: { school: school?.name ?? "School", locale: school?.defaultLocale ?? "en", examName: exam.name, term: exam.term || undefined, className: level?.name ?? "" },
    papers,
  };
}

/** Exam routine PDF. Holds no student data, so it is not audited. */
export async function exportRoutinePdf(actor: Actor, examId: string, section?: string, logo?: string): Promise<Fail | { ok: true; pdf: Buffer }> {
  const d = await loadExam(actor, examId, section);
  if (!d.ok) return d;
  const sectionCount = new Set(d.papers.map((p) => p.sectionId)).size;
  const papers: Paper[] = d.papers.map(({ section: s, subject, maxMarks, date }) => ({ section: s, subject, maxMarks, date }));
  return { ok: true, pdf: await renderRoutine({ ...d.head, logo: await resolveLogo(actor.institutionId, logo), papers, sectionCount }) };
}

/** Admit cards for ACTIVE students in the visible sections that have papers. Contains student names: audited. */
export async function exportAdmitCardsPdf(actor: Actor, examId: string, section?: string, logo?: string): Promise<Fail | { ok: true; pdf: Buffer; students: number }> {
  const d = await loadExam(actor, examId, section);
  if (!d.ok) return d;
  const { institutionId } = actor;
  const bySection = new Map<string, Paper[]>();
  for (const p of d.papers) bySection.set(p.sectionId, [...(bySection.get(p.sectionId) ?? []), p]);
  const kids = (await Student.find({ institutionId, status: "ACTIVE", sectionId: { $in: [...bySection.keys()] } }, "studentNumber firstName lastName sectionId").limit(MAX_CARDS + 1).lean()) as unknown as Array<{ studentNumber: string; firstName: string; lastName?: string; sectionId: unknown }>;
  if (!kids.length) return { ok: false, error: "No active students in these sections" };
  if (kids.length > MAX_CARDS) return { ok: false, error: `Too many students at once (limit ${MAX_CARDS}). Print one section at a time.` };
  const secName = new Map(d.papers.map((p) => [p.sectionId, p.section]));
  const students = kids
    .map((k) => ({ name: fullName(k), roll: k.studentNumber, section: secName.get(String(k.sectionId)) as string, papers: [...(bySection.get(String(k.sectionId)) ?? [])].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.subject.localeCompare(b.subject)).map((p) => ({ subject: p.subject, date: p.date })) }))
    .sort((a, b) => a.section.localeCompare(b.section) || a.roll.localeCompare(b.roll, undefined, { numeric: true }));
  const pdf = await renderAdmitCards({ ...d.head, logo: await resolveLogo(actor.institutionId, logo), students });
  await AuditEvent.create({ institutionId, actorMembershipId: actor.membershipId, action: "ADMIT_CARDS_EXPORTED", entityType: "Exam", entityId: examId, metadata: { section: section ?? null, students: students.length } });
  return { ok: true, pdf, students: students.length };
}
