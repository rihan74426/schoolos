import "server-only";
import { can, toCsv } from "@schoolos/core";
import { AttendanceSession, AuditEvent, Student } from "@schoolos/db";
import type { Actor } from "./auth";
import { AuthError } from "./auth";
import { attendanceSections } from "./attendance";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 92;
const MAX_STUDENTS = 5000;
type Fail = { ok: false; error: string };
type Entry = { studentId: unknown; status: "PRESENT" | "LATE" | "ABSENT" | "EXCUSED" };

const span = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
const real = (d: string) => DAY.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

/**
 * Per-student attendance counts for submitted (ACTIVE) sessions in a date range (school days, inclusive).
 * Raw counts only: what counts as "attended" or "low attendance" is a school policy, not decided here.
 * Teachers get only sections they are assigned to; teacher notes are never exported.
 */
export async function exportAttendanceCsv(actor: Actor, q: { from: string; to: string; sectionId?: string }): Promise<Fail | { ok: true; csv: string; rows: number }> {
  if (!can(actor.role, "attendance:report")) throw new AuthError(403, "Your role cannot export attendance");
  if (!real(q.from) || !real(q.to) || q.from > q.to) return { ok: false, error: "Choose a valid date range" };
  if (span(q.from, q.to) > MAX_DAYS) return { ok: false, error: `Choose at most ${MAX_DAYS} days` };
  const { institutionId } = actor;
  const allowed = await attendanceSections(actor);
  const chosen = q.sectionId ? allowed.filter((s) => s.id === q.sectionId) : allowed;
  if (q.sectionId && !chosen.length) return { ok: false, error: "Section not found" };
  if (!chosen.length) return { ok: false, error: "No sections available" };
  const ids = chosen.map((s) => s.id);
  const label = new Map(chosen.map((s) => [s.id, s.label]));

  const [students, sessions] = await Promise.all([
    Student.find({ institutionId, sectionId: { $in: ids }, status: "ACTIVE" }, "studentNumber firstName lastName sectionId").sort({ studentNumber: 1 }).limit(MAX_STUDENTS + 1).lean() as unknown as Promise<Array<{ _id: unknown; studentNumber: string; firstName: string; lastName?: string; sectionId: unknown }>>,
    AttendanceSession.find({ institutionId, sectionId: { $in: ids }, status: "ACTIVE", date: { $gte: q.from, $lte: q.to } }, "sectionId entries").lean() as unknown as Promise<Array<{ sectionId: unknown; entries: Entry[] }>>,
  ]);
  if (students.length > MAX_STUDENTS) return { ok: false, error: "Too many students: choose one section" };

  const daysBySection = new Map<string, number>();
  const tally = new Map<string, Record<Entry["status"], number>>();
  for (const s of sessions) {
    daysBySection.set(String(s.sectionId), (daysBySection.get(String(s.sectionId)) ?? 0) + 1);
    for (const e of s.entries) {
      const t = tally.get(String(e.studentId)) ?? { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 };
      t[e.status] += 1;
      tally.set(String(e.studentId), t);
    }
  }
  const rows = students.map((s) => {
    const t = tally.get(String(s._id)) ?? { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 };
    return [s.studentNumber, [s.firstName, s.lastName].filter(Boolean).join(" "), label.get(String(s.sectionId)) ?? "", daysBySection.get(String(s.sectionId)) ?? 0, t.PRESENT, t.LATE, t.ABSENT, t.EXCUSED];
  });
  await AuditEvent.create({ institutionId, actorMembershipId: actor.membershipId, action: "ATTENDANCE_EXPORTED", entityType: "AttendanceSession", entityId: `${q.from}..${q.to}`, metadata: { rows: rows.length, sections: ids.length, sectionScoped: Boolean(q.sectionId) } });
  return { ok: true, csv: toCsv(["Student no.", "Student", "Class", "Days recorded", "Present", "Late", "Absent", "Excused"], rows), rows: rows.length };
}
