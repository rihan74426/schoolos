import { cache } from "react";
import "server-only";
import { setupProgress } from "@schoolos/core";
import { AcademicYear, AttendanceSession, ClassSubject, GradeLevel, InstitutionLogo, Membership, Section, Student } from "@schoolos/db";

// Cached per request (shell and dashboard both read it). The key is the id as text so equal ids share one result.
const setupProgressFor = cache(async (institutionId: string) => {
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
});

export function getSetupProgress(institutionId: unknown) {
  return setupProgressFor(String(institutionId));
}
