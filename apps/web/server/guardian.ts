import "server-only";
import { Guardian, GradeLevel, Section, Student } from "@schoolos/db";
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
