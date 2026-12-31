import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import { hifzProgress, invoiceSummary } from "@schoolos/core";
import type { ClientSession } from "mongoose";
import { AttendanceSession, AuditEvent, Exam, Guardian, HifzEntry, GradeLevel, Invoice, Notice, ResultSnapshot, Section, Student, withOptionalTransaction } from "@schoolos/db";
import { todayInDhaka } from "./dates";
import { getInstitutionPolicy } from "./policy";
import { hifzSettings } from "./hifz";
import { getTimetableForSection } from "./timetable";
import { loadFeeCalendar } from "./fee-calendar";
import type { Actor } from "./auth";

/**
 * Children this login may see. The ONLY path from a guardian login to student data:
 * membership -> Guardian.studentLinks -> students, every query scoped by institutionId.
 */
export async function listMyChildren(actor: Actor) {
  const { institutionId } = actor;
  const guardian = (await Guardian.findOne({ institutionId, membershipId: actor.membershipId }).lean()) as unknown as
    | { fullName: string; studentLinks?: Array<{ studentId: unknown; relationship: string }> }
    | null;
  if (!guardian?.studentLinks?.length) return { guardianName: guardian?.fullName ?? "", children: [] };
  const ids = guardian.studentLinks.map((l) => l.studentId);
  const students = (await Student.find({ institutionId, _id: { $in: ids } }).sort({ firstName: 1 }).lean()) as unknown as Array<{
    _id: unknown; studentNumber: string; firstName: string; lastName?: string; status: string; sectionId?: unknown;
  }>;
  const sectionIds = [...new Set(students.map((s) => s.sectionId).filter(Boolean).map(String))];
  // No populate(): scoped lookups, joined in code.
  const sections = sectionIds.length
    ? ((await Section.find({ institutionId, _id: { $in: sectionIds } }).lean()) as unknown as Array<{ _id: unknown; name: string; gradeLevelId: unknown }>)
    : [];
  const levels = sections.length
    ? ((await GradeLevel.find({ institutionId, _id: { $in: sections.map((s) => s.gradeLevelId) } }).lean()) as unknown as Array<{ _id: unknown; name: string }>)
    : [];
  const levelName = new Map(levels.map((l) => [String(l._id), l.name]));
  const sectionLabel = new Map(sections.map((s) => [String(s._id), `${levelName.get(String(s.gradeLevelId)) ?? "Class"} – ${s.name}`]));
  const relation = new Map(guardian.studentLinks.map((l) => [String(l.studentId), l.relationship]));
  return {
    guardianName: guardian.fullName,
    children: students.map((s) => ({
      id: String(s._id),
      name: [s.firstName, s.lastName].filter(Boolean).join(" "),
      number: s.studentNumber,
      status: s.status,
      section: s.sectionId ? sectionLabel.get(String(s.sectionId)) ?? "—" : "—",
      relationship: relation.get(String(s._id)) ?? "",
    })),
  };
}

/**
 * Gate for every per-child read: the student id must be in THIS login's Guardian.studentLinks.
 * Returns the student id string or null. Nothing below accepts a student id without passing here.
 */
async function ownChild(actor: Actor, studentId: string): Promise<string | null> {
  if (!isObjectIdOrHexString(studentId)) return null;
  const guardian = (await Guardian.findOne({
    institutionId: actor.institutionId,
    membershipId: actor.membershipId,
    "studentLinks.studentId": studentId,
  }).lean()) as unknown;
  return guardian ? String(studentId) : null;
}

export async function getChildAttendance(actor: Actor, studentId: string, limit = 60) {
  const id = await ownChild(actor, studentId);
  if (!id) return null;
  const rows = (await AttendanceSession.find(
    { institutionId: actor.institutionId, status: "ACTIVE", "entries.studentId": id },
    { date: 1, entries: { $elemMatch: { studentId: id } } },
  )
    .sort({ date: -1 })
    .limit(Math.min(Math.max(limit, 1), 120))
    .lean()) as unknown as Array<{ date: string; entries?: Array<{ status: string }> }>;
  // Teacher notes stay internal: only date + status leave this function.
  const days = rows.filter((r) => r.entries?.[0]).map((r) => ({ date: r.date, status: r.entries![0].status }));
  const count = (st: string) => days.filter((d) => d.status === st).length;
  return { days, summary: { present: count("PRESENT"), late: count("LATE"), absent: count("ABSENT"), excused: count("EXCUSED") } };
}

export async function getChildInvoices(actor: Actor, studentId: string) {
  const id = await ownChild(actor, studentId);
  if (!id) return null;
  const policy = await getInstitutionPolicy(actor.institutionId);
  // No policy on file means no late fee; never let a missing rule crash the parent's page.
  const lateFee = (policy?.policy as { fees?: { lateFee?: unknown } } | undefined)?.fees?.lateFee ?? { mode: "NONE" };
  const today = todayInDhaka();
  const cal = await loadFeeCalendar(actor.institutionId);
  const rows = (await Invoice.find({ institutionId: actor.institutionId, studentId: id, status: { $ne: "VOID" } })
    .sort({ dueDate: -1 })
    .limit(60)
    .lean()) as unknown as Array<{ _id: unknown; invoiceNumber: string; period: string; dueDate: string; status: string; lines: Array<{ title: string; amountMinor: number }> }>;
  return rows.map((inv) => ({
    id: String(inv._id),
    number: inv.invoiceNumber,
    period: inv.period,
    dueDate: inv.dueDate,
    status: inv.status,
    lines: inv.lines.map((l) => ({ title: l.title, amountMinor: l.amountMinor })),
    ...invoiceSummary(inv, lateFee, today, cal),
  }));
}

/** Published results only, latest snapshot per exam, reduced to this one child's row. Other students' rows never leave. */
export async function getChildResults(actor: Actor, studentId: string) {
  const id = await ownChild(actor, studentId);
  if (!id) return null;
  const { institutionId } = actor;
  const exams = (await Exam.find({ institutionId, status: "PUBLISHED" }).sort({ updatedAt: -1 }).limit(50).lean()) as unknown as Array<{ _id: unknown; resultVersion: number }>;
  // Only each exam's latest snapshot, and only this child's row: snapshots hold the whole class.
  const snaps = exams.length
    ? ((await ResultSnapshot.find(
        { institutionId, $or: exams.map((e) => ({ examId: e._id, version: e.resultVersion })) },
        { examId: 1, version: 1, examName: 1, term: 1, publishedAt: 1, results: { $elemMatch: { studentId: id } } },
      ).lean()) as unknown as Array<{ examId: unknown; version: number; examName: string; term?: string; publishedAt: Date; results?: Array<Record<string, unknown>> }>)
    : [];
  return snaps.flatMap((sn) => {
    const row = sn.results?.[0];
    if (!row || String(row.studentId) !== id) return [];
    // Staff-only fields never leave the service (the principal's internal override reason).
    const { overrideReason: _internal, ...safe } = row;
    void _internal;
    return [{ examId: String(sn.examId), name: sn.examName, term: sn.term ?? "", version: sn.version, publishedAt: sn.publishedAt.toISOString(), result: safe }];
  });
}

/** The logged-in guardian's own SMS opt-in. Consent is per guardian record (phone), so it covers every linked child. */
export async function getMySmsConsent(actor: Actor) {
  const g = (await Guardian.findOne({ institutionId: actor.institutionId, membershipId: actor.membershipId }).lean()) as unknown as
    | { phone?: string; consent?: { sms?: boolean } }
    | null;
  return g ? { hasPhone: Boolean(g.phone), sms: Boolean(g.consent?.sms) } : null;
}

/** Guardian turns their own SMS alerts on/off. Scoped by membership, so it can only ever touch their own record. */
export async function setMySmsConsent(actor: Actor, sms: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const { institutionId, membershipId } = actor;
  const g = (await Guardian.findOne({ institutionId, membershipId }).lean()) as unknown as { _id: unknown; phone?: string } | null;
  if (!g) return { ok: false, error: "Guardian not found" };
  if (sms && !g.phone) return { ok: false, error: "Ask the school office to add your mobile number first" };
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    // Guarded: only a real change writes, so a double tap or race leaves one audit row.
    const res = await Guardian.updateOne(
      { _id: g._id, institutionId, membershipId, "consent.sms": { $ne: sms } },
      { $set: { "consent.sms": sms, "consent.recordedAt": new Date(), "consent.recordedByMembershipId": membershipId, ...(sms ? { "consent.source": "APP" } : {}) } },
      opts,
    );
    if (res.modifiedCount === 0) return;
    await AuditEvent.create(
      [{ institutionId, actorMembershipId: membershipId, action: "GUARDIAN_SMS_CONSENT_UPDATED", entityType: "Guardian", entityId: String(g._id), metadata: { sms, ...(sms ? { source: "APP" } : {}) } }],
      opts,
    );
  });
  return { ok: true };
}

/** School notices addressed to this guardian's children (everyone, their class, or their section). Newest first. */
export async function listMyNotices(actor: Actor, limit = 20) {
  const { institutionId } = actor;
  const guardian = (await Guardian.findOne({ institutionId, membershipId: actor.membershipId }).lean()) as unknown as { studentLinks?: Array<{ studentId: unknown }> } | null;
  const ids = (guardian?.studentLinks ?? []).map((l) => l.studentId);
  const students = ids.length ? ((await Student.find({ institutionId, _id: { $in: ids }, status: "ACTIVE" }, "sectionId").lean()) as unknown as Array<{ sectionId?: unknown }>) : [];
  const sectionIds = [...new Set(students.map((s) => s.sectionId).filter(Boolean).map(String))];
  const sections = sectionIds.length ? ((await Section.find({ institutionId, _id: { $in: sectionIds } }, "gradeLevelId").lean()) as unknown as Array<{ gradeLevelId: unknown }>) : [];
  const gradeIds = [...new Set(sections.map((s) => String(s.gradeLevelId)))];
  // A guardian with no active child sees nothing, not even "everyone" notices.
  if (!students.length) return [];
  const rows = (await Notice.find(
    { institutionId, $or: [{ "audience.kind": "ALL" }, { "audience.sectionId": { $in: sectionIds } }, { "audience.gradeLevelId": { $in: gradeIds } }] },
    "title body createdAt",
  ).sort({ createdAt: -1 }).limit(limit).lean()) as unknown as Array<{ _id: unknown; title: string; body: string; createdAt: Date }>;
  return rows.map((r) => ({ id: String(r._id), title: r.title, body: r.body, at: r.createdAt.toISOString() }));
}

/** Weekly timetable of the child's current section. Passes the ownChild gate first. */
export async function getChildTimetable(actor: Actor, studentId: string) {
  const id = await ownChild(actor, studentId);
  if (!id) return null;
  const kid = (await Student.findOne({ institutionId: actor.institutionId, _id: id, status: "ACTIVE" }, "sectionId").lean()) as unknown as { sectionId?: unknown } | null;
  if (!kid?.sectionId) return { shape: null, slots: [] };
  const t = await getTimetableForSection(actor.institutionId, kid.sectionId);
  if (!t) return { shape: null, slots: [] };
  // Parents see subject and teacher name only.
  return { shape: t.shape, slots: t.slots.map(({ weekday, period, subject, teacher }) => ({ weekday, period, subject, teacher })) };
}

/**
 * Hifz progress and the latest register rows for the guardian's own child. Teacher notes never leave:
 * only date, kind, where, mistakes and quality. Progress counts SABAQ pages only (same rule as staff).
 */
export async function getChildHifz(actor: Actor, studentId: string) {
  const id = await ownChild(actor, studentId);
  if (!id) return null;
  const { institutionId } = actor;
  const [settings, sabaq, recent] = await Promise.all([
    hifzSettings(institutionId),
    HifzEntry.find({ institutionId, studentId: id, kind: "SABAQ" }, "date para fromPage toPage").limit(3000).lean() as unknown as Promise<Array<{ date: string; para: number; fromPage: number; toPage: number }>>,
    HifzEntry.find({ institutionId, studentId: id }, "date kind para fromPage toPage mistakes rating").sort({ date: -1, createdAt: -1 }).limit(30).lean() as unknown as Promise<Array<{ date: string; kind: string; para: number; fromPage: number; toPage: number; mistakes?: number; rating?: string }>>,
  ]);
  const p = hifzProgress(sabaq, settings.pagesPerPara);
  return {
    pagesMemorized: p.pagesMemorized,
    parasCompleted: p.completedParas.length,
    last: p.last,
    recent: recent.map((r) => ({ date: r.date, kind: r.kind, para: r.para, fromPage: r.fromPage, toPage: r.toPage, mistakes: r.mistakes ?? null, rating: r.rating ?? "" })),
  };
}
