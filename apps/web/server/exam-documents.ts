import "server-only";
import { createHash } from "node:crypto";
import { isObjectIdOrHexString } from "mongoose";
import { can } from "@schoolos/core";
import { AdmitCardIssue, Assessment, AuditEvent, Exam, ExamAccommodation, ExamSeat, GradeLevel, Institution, Room, Section, Student, Subject, tenantBulkWrite } from "@schoolos/db";
import type { Actor } from "./auth";
import { visibleSectionIds } from "./results";
import { examCandidates } from "./candidates";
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
  const all = (await Assessment.find({ institutionId, examId }).lean()) as unknown as Array<{ sectionId: unknown; subjectId: unknown; maxMarks: number; date?: string; startTime?: string; endTime?: string }>;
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
  const papers = all.filter((a) => wanted(String(a.sectionId))).map((a) => ({ sectionId: String(a.sectionId), section: secName.get(String(a.sectionId)) as string, subject: subName.get(String(a.subjectId)) ?? "—", maxMarks: a.maxMarks, date: a.date ?? null, startTime: a.startTime ?? null, endTime: a.endTime ?? null }));
  if (!papers.length) return { ok: false, error: "No papers found for this exam or section" } as Fail;
  return {
    ok: true as const,
    head: { school: school?.name ?? "School", locale: school?.defaultLocale ?? "en", examName: exam.name, term: exam.term || undefined, className: level?.name ?? "" },
    papers,
  };
}

/** A short, stable serial for one student's card in one exam. Not secret: it tells a card from a copy, it does not prove anything alone. */
export const admitSerial = (institutionId: unknown, examId: string, studentId: string) =>
  `AC-${createHash("sha256").update(`${String(institutionId)}:${examId}:${studentId}`).digest("hex").slice(0, 10).toUpperCase()}`;

/** Room and seat from the exam's seating plan (if any), plus the serial and how many times this card has been printed. Printing counts as an issue. */
async function issueDetails(institutionId: unknown, examId: string, studentIds: string[]) {
  const now = new Date();
  const [seats, rooms] = await Promise.all([
    ExamSeat.find({ institutionId, examId, studentId: { $in: studentIds } }).lean() as unknown as Promise<Array<{ studentId: unknown; roomId: unknown; row: number; column: number }>>,
    Room.find({ institutionId }, "name").lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
  ]);
  await tenantBulkWrite(AdmitCardIssue, institutionId, studentIds.map((id) => ({
    updateOne: {
      filter: { institutionId, examId, studentId: id },
      update: { $setOnInsert: { serial: admitSerial(institutionId, examId, id), firstIssuedAt: now }, $set: { lastIssuedAt: now }, $inc: { issueCount: 1 } },
      upsert: true,
    },
  })));
  const issues = (await AdmitCardIssue.find({ institutionId, examId, studentId: { $in: studentIds } }).lean()) as unknown as Array<{ studentId: unknown; serial: string; issueCount: number }>;
  const roomName = new Map(rooms.map((r) => [String(r._id), r.name]));
  const seatOf = new Map(seats.map((x) => [String(x.studentId), x]));
  const out = new Map<string, { serial: string; reissue: number; room?: string; seat?: string }>();
  for (const i of issues) {
    const seat = seatOf.get(String(i.studentId));
    out.set(String(i.studentId), { serial: i.serial, reissue: i.issueCount, room: seat ? roomName.get(String(seat.roomId)) : undefined, seat: seat ? `${seat.row}-${seat.column}` : undefined });
  }
  return out;
}

/** Exam routine PDF. Holds no student data, so it is not audited. */
export async function exportRoutinePdf(actor: Actor, examId: string, section?: string, logo?: string): Promise<Fail | { ok: true; pdf: Buffer }> {
  const d = await loadExam(actor, examId, section);
  if (!d.ok) return d;
  const sectionCount = new Set(d.papers.map((p) => p.sectionId)).size;
  const papers: Paper[] = d.papers.map(({ section: s, subject, maxMarks, date, startTime, endTime }) => ({ section: s, subject, maxMarks, date, startTime, endTime }));
  return { ok: true, pdf: await renderRoutine({ ...d.head, logo: await resolveLogo(actor.institutionId, logo), papers, sectionCount }) };
}

/** Admit cards for ACTIVE students in the visible sections that have papers. Contains student names: audited. */
export async function exportAdmitCardsPdf(actor: Actor, examId: string, section?: string, logo?: string): Promise<Fail | { ok: true; pdf: Buffer; students: number }> {
  const d = await loadExam(actor, examId, section);
  if (!d.ok) return d;
  const { institutionId } = actor;
  const bySection = new Map<string, Paper[]>();
  for (const p of d.papers) bySection.set(p.sectionId, [...(bySection.get(p.sectionId) ?? []), p]);
  const kids = (await examCandidates(institutionId, examId, { onlySections: [...bySection.keys()], limit: MAX_CARDS + 1 })).students;
  if (!kids.length) return { ok: false, error: "No active students in these sections" };
  if (kids.length > MAX_CARDS) return { ok: false, error: `Too many students at once (limit ${MAX_CARDS}). Print one section at a time.` };
  const secName = new Map(d.papers.map((p) => [p.sectionId, p.section]));
  const students = kids
    .map((k) => ({ id: String(k._id), name: fullName(k), roll: k.studentNumber, section: secName.get(String(k.sectionId)) as string, papers: [...(bySection.get(String(k.sectionId)) ?? [])].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.subject.localeCompare(b.subject)).map((p) => ({ subject: p.subject, date: p.date, time: p.startTime && p.endTime ? `${p.startTime}-${p.endTime}` : "" })) }))
    .sort((a, b) => a.section.localeCompare(b.section) || a.roll.localeCompare(b.roll, undefined, { numeric: true }));
  const extras = await issueDetails(institutionId, examId, students.map((st) => st.id));
  // Arrangements the student needs (kinds only; the private note is never printed).
  const accs = (await ExamAccommodation.find({ institutionId, examId, studentId: { $in: students.map((st) => st.id) } }, "studentId kind").lean()) as unknown as Array<{ studentId: unknown; kind: string }>;
  const kindsOf = new Map<string, string[]>();
  for (const a of accs) kindsOf.set(String(a.studentId), [...(kindsOf.get(String(a.studentId)) ?? []), a.kind]);
  const withExtras = students.map((st) => ({ ...st, ...extras.get(st.id), ...(kindsOf.has(st.id) ? { arrangements: kindsOf.get(st.id) } : {}) }));
  const pdf = await renderAdmitCards({ ...d.head, logo: await resolveLogo(actor.institutionId, logo), students: withExtras });
  await AuditEvent.create({ institutionId, actorMembershipId: actor.membershipId, action: "ADMIT_CARDS_EXPORTED", entityType: "Exam", entityId: examId, metadata: { section: section ?? null, students: students.length } });
  return { ok: true, pdf, students: students.length };
}

const SERIAL_RE = /^AC-[0-9A-F]{10}$/;
export type SerialCheck =
  | { state: "BAD_FORMAT" | "NOT_FOUND" }
  | { state: "FOUND"; serial: string; exam: string; student: string; studentNumber: string; section: string; studentStatus: string; issueCount: number; firstIssuedAt: string; lastIssuedAt: string };

/**
 * Check an admit card serial at the exam hall. Scoped to the school; a teacher only sees students of sections they teach
 * (anything else reads as "not found", never a hint that the serial exists). Read only.
 */
export async function verifyAdmitSerial(actor: Actor, raw: unknown): Promise<SerialCheck | Fail> {
  if (!can(actor.role, "exams:read")) return { ok: false, error: "Your role cannot view exams" };
  const serial = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!SERIAL_RE.test(serial)) return { state: "BAD_FORMAT" };
  const { institutionId } = actor;
  const issue = (await AdmitCardIssue.findOne({ institutionId, serial }).lean()) as unknown as { examId: unknown; studentId: unknown; issueCount: number; firstIssuedAt: Date; lastIssuedAt: Date } | null;
  if (!issue) return { state: "NOT_FOUND" };
  const [student, exam, visible] = await Promise.all([
    Student.findOne({ _id: issue.studentId, institutionId }).lean() as unknown as Promise<{ firstName: string; lastName?: string; studentNumber?: string; sectionId?: unknown; status?: string } | null>,
    Exam.findOne({ _id: issue.examId, institutionId }, "name").lean() as unknown as Promise<{ name: string } | null>,
    visibleSectionIds(actor),
  ]);
  if (!student || !exam || (visible && !visible.has(String(student.sectionId)))) return { state: "NOT_FOUND" };
  const section = student.sectionId ? ((await Section.findOne({ _id: student.sectionId, institutionId }, "name").lean()) as unknown as { name: string } | null) : null;
  return { state: "FOUND", serial, exam: exam.name, student: fullName(student), studentNumber: student.studentNumber ?? "", section: section?.name ?? "", studentStatus: student.status ?? "", issueCount: issue.issueCount, firstIssuedAt: issue.firstIssuedAt.toISOString(), lastIssuedAt: issue.lastIssuedAt.toISOString() };
}
