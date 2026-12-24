import { cache } from "react";
import "server-only";
import { setupProgress } from "@schoolos/core";
import { AcademicYear, AttendanceSession, ClassSubject, GradeLevel, InstitutionLogo, Membership, Section, Student } from "@schoolos/db";

// Cached per request (shell and dashboard both read it). The key is the id as text so equal ids share one result.
const setupProgressFor = cache(async (institutionId: string) => {
  const [currentYears, gradeLevels, sections, students, attendanceSessions, classSubjects, logos, staff] = await Promise.all([
    AcademicYear.exists({ institutionId, isCurrent: true }),
    GradeLevel.exists({ institutionId }),
    Section.exists({ institutionId, status: "ACTIVE" }),
    Student.exists({ institutionId, status: "ACTIVE" }),
    AttendanceSession.exists({ institutionId, status: "ACTIVE" }),
    ClassSubject.exists({ institutionId }),
    InstitutionLogo.exists({ institutionId }),
    // Anyone beyond the founder: another active staff member (guardians are not staff).
    Membership.exists({ institutionId, active: true, role: { $nin: ["OWNER", "GUARDIAN"] } }),
  ]);
  // The pure progress function only asks whether each count is > 0. Find the
  // first matching document rather than counting every student or attendance day.
  return setupProgress({
    currentYears: Number(Boolean(currentYears)),
    gradeLevels: Number(Boolean(gradeLevels)),
    sections: Number(Boolean(sections)),
    students: Number(Boolean(students)),
    attendanceSessions: Number(Boolean(attendanceSessions)),
    classSubjects: Number(Boolean(classSubjects)),
    logos: Number(Boolean(logos)),
    staff: Number(Boolean(staff)),
  });
});

export function getSetupProgress(institutionId: unknown) {
  return setupProgressFor(String(institutionId));
}
