import "server-only";
import { setupProgress } from "@schoolos/core";
import { AcademicYear, AttendanceSession, ClassSubject, GradeLevel, InstitutionLogo, Membership, Section, Student } from "@schoolos/db";

export async function getSetupProgress(institutionId: unknown) {
  const [currentYears, gradeLevels, sections, students, attendanceSessions, classSubjects, logos, staff] = await Promise.all([
    AcademicYear.countDocuments({ institutionId, isCurrent: true }),
    GradeLevel.countDocuments({ institutionId }),
    Section.countDocuments({ institutionId, status: "ACTIVE" }),
    Student.countDocuments({ institutionId, status: "ACTIVE" }),
    AttendanceSession.countDocuments({ institutionId, status: "ACTIVE" }),
    ClassSubject.countDocuments({ institutionId }),
    InstitutionLogo.countDocuments({ institutionId }),
    // Anyone beyond the founder: another active staff member (guardians are not staff).
    Membership.countDocuments({ institutionId, active: true, role: { $nin: ["OWNER", "GUARDIAN"] } }),
  ]);
  return setupProgress({ currentYears, gradeLevels, sections, students, attendanceSessions, classSubjects, logos, staff });
}
