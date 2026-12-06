import "server-only";
import { can } from "@schoolos/core";
import { AuditEvent, Institution } from "@schoolos/db";
import type { Actor } from "./auth";
import { getResults } from "./results";
import { resolveLogo } from "./logo";
import { renderMarksheet, type MarksheetRow } from "./pdf/marksheet";

type Fail = { ok: false; error: string };

/**
 * Class marksheet PDF for a PUBLISHED exam (latest snapshot). Same scope as the results page: teachers only get
 * sections they teach. Optional `section` (name) narrows it. Every download is audited. No ranking (deferred).
 */
export async function exportMarksheetPdf(actor: Actor, examId: string, section?: string, logo?: string): Promise<Fail | { ok: true; pdf: Buffer; version: number }> {
  if (!can(actor.role, "exams:read")) return { ok: false, error: "Your role cannot view results" };
  const data = await getResults(actor, examId);
  if (!data) return { ok: false, error: "Published results not found" };
  const picked = section ? data.results.filter((r) => r.section === section) : data.results;
  if (!picked.length) return { ok: false, error: "No students in that section" };
  const school = (await Institution.findOne({ _id: actor.institutionId }).select("name").lean()) as unknown as { name?: string } | null;
  const rows: MarksheetRow[] = picked.map((r) => ({
    studentNumber: r.studentNumber,
    name: r.name,
    section: r.section,
    subjects: (r.subjects as Array<{ name: string; status: string; marks: number | null; passed: boolean | null }>).map((s) => ({ name: s.name, status: s.status, marks: s.marks, passed: s.passed })),
    totalMarks: r.totalMarks,
    totalMax: r.totalMax,
    percent: r.percent,
    gpa: r.gpa,
    grade: r.grade,
    passed: r.passed,
  }));
  const pdf = await renderMarksheet({ school: school?.name ?? "School", examName: data.exam.name, className: data.exam.className, term: data.exam.term || undefined, version: data.version, publishedOn: data.publishedAt.slice(0, 10), rows, logo: await resolveLogo(actor.institutionId, logo) });
  await AuditEvent.create({
    institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action: "MARKSHEET_EXPORTED", entityType: "Exam", entityId: examId,
    metadata: { version: data.version, section: section ?? null, students: rows.length },
  });
  return { ok: true, pdf, version: data.version };
}
