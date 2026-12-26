import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import { can, toCsv } from "@schoolos/core";
import { AuditEvent, GradeLevel, Guardian, Section, Student } from "@schoolos/db";
import type { Actor } from "./auth";
import { AuthError } from "./auth";
import { todayInDhaka } from "./dates";
import { studentSearchFilter } from "./students";

const MAX_ROWS = 5000;
type StudentRow = { _id: unknown; studentNumber: string; firstName: string; lastName?: string; dateOfBirth?: Date; gender?: string; sectionId?: unknown; status: string };
type GuardianRow = { fullName: string; phone?: string; consent?: { sms?: boolean }; studentLinks: Array<{ studentId: unknown; relationship: string; isPrimary: boolean }> };

/** Student list as CSV: number, name, class, status, birth date and primary guardian with SMS consent. Audited; school scoped. */
export async function exportStudentsCsv(actor: Actor, opts: { sectionId?: string; status?: string; q?: string }): Promise<{ csv: string; rows: number; truncated: boolean; today: string }> {
  if (!can(actor.role, "student:export")) throw new AuthError(403, "Your role cannot export students");
  const { institutionId } = actor;
  const today = todayInDhaka();
  const filter: Record<string, unknown> = { institutionId };
  if (opts.sectionId && isObjectIdOrHexString(opts.sectionId)) filter.sectionId = opts.sectionId;
  Object.assign(filter, studentSearchFilter(opts.q));
  if (opts.status !== "all") filter.status = opts.status === "WITHDRAWN" ? "WITHDRAWN" : "ACTIVE";

  const found = (await Student.find(filter).sort({ studentNumber: 1 }).limit(MAX_ROWS + 1).lean()) as unknown as StudentRow[];
  const truncated = found.length > MAX_ROWS;
  const students = truncated ? found.slice(0, MAX_ROWS) : found;
  const ids = students.map((s) => s._id);
  const sectionIds = [...new Set(students.map((s) => s.sectionId).filter(Boolean).map(String))];
  const [guardians, sections] = await Promise.all([
    ids.length ? (Guardian.find({ institutionId, "studentLinks.studentId": { $in: ids } }).lean() as unknown as Promise<GuardianRow[]>) : [],
    sectionIds.length ? (Section.find({ institutionId, _id: { $in: sectionIds } }).lean() as unknown as Promise<Array<{ _id: unknown; name: string; gradeLevelId: unknown }>>) : [],
  ]);
  const gradeIds = [...new Set(sections.map((s) => String(s.gradeLevelId)))];
  const grades = gradeIds.length ? ((await GradeLevel.find({ institutionId, _id: { $in: gradeIds } }).lean()) as unknown as Array<{ _id: unknown; name: string }>) : [];
  const gradeName = new Map(grades.map((g) => [String(g._id), g.name]));
  const label = new Map(sections.map((s) => [String(s._id), `${gradeName.get(String(s.gradeLevelId)) ?? ""} ${s.name}`.trim()]));

  // Primary guardian per student; falls back to the first linked guardian.
  const primary = new Map<string, { g: GuardianRow; rel: string }>();
  for (const g of guardians) {
    for (const l of g.studentLinks) {
      const key = String(l.studentId);
      if (l.isPrimary || !primary.has(key)) primary.set(key, { g, rel: l.relationship });
    }
  }
  const rows = students.map((s) => {
    const p = primary.get(String(s._id));
    return [
      s.studentNumber, [s.firstName, s.lastName].filter(Boolean).join(" "), s.sectionId ? label.get(String(s.sectionId)) ?? "" : "", s.status,
      s.dateOfBirth ? s.dateOfBirth.toISOString().slice(0, 10) : "", s.gender ?? "", p?.g.fullName ?? "", p?.rel ?? "", p?.g.phone ?? "", p ? (p.g.consent?.sms ? "yes" : "no") : "",
    ];
  });
  await AuditEvent.create({ institutionId, actorMembershipId: actor.membershipId, action: "STUDENTS_EXPORTED", entityType: "Student", entityId: today, metadata: { rows: rows.length, truncated, status: opts.status ?? "ACTIVE", sectionScoped: Boolean(filter.sectionId), searched: Boolean(filter.$or) } });
  const csv = toCsv(["Student no.", "Student", "Class", "Status", "Date of birth", "Gender", "Guardian", "Relationship", "Guardian phone", "SMS consent"], rows);
  return { csv, rows: rows.length, truncated, today };
}
