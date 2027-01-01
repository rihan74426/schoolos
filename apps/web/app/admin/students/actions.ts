"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { addGuardian, createStudent, setGuardianAlertLocale, setGuardianConsent, enrollStudent, importStudents, setStudentStatus, updateStudent } from "@/server/students";
import type { ImportReport } from "@/server/students";
import { connectDb, Institution } from "@schoolos/db";
import { createGuardianInvitation } from "@/server/invitations";
import { appOrigin } from "@/server/origin";
import type { InviteState } from "@/app/admin/settings/actions";

export type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

async function run(fn: (actor: Awaited<ReturnType<typeof requirePermission>>) => Promise<{ ok: true } | { ok: false; error: string }>, okMessage: string): Promise<FormState> {
  try {
    const actor = await requirePermission("student:write");
    const result = await fn(actor);
    if (!result.ok) return { ok: false, message: result.error };
    revalidatePath("/admin/students", "layout");
    return { ok: true, message: okMessage };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

function guardianFrom(fd: FormData) {
  const fullName = text(fd, "guardianName").trim();
  const phone = text(fd, "guardianPhone").trim();
  if (!fullName && !phone) return undefined;
  return { fullName, phone, relationship: text(fd, "guardianRelationship").trim() || "Guardian", isPrimary: true };
}

export async function createStudentAction(_: FormState, fd: FormData) {
  return run(
    (actor) =>
      createStudent(
        {
          studentNumber: text(fd, "studentNumber"),
          firstName: text(fd, "firstName"),
          lastName: text(fd, "lastName"),
          dateOfBirth: text(fd, "dateOfBirth"),
          gender: text(fd, "gender"),
          guardian: guardianFrom(fd),
        },
        text(fd, "sectionId") || undefined,
        actor,
      ),
    "Student added",
  );
}

export async function enrollStudentAction(_: FormState, fd: FormData) {
  return run((actor) => enrollStudent({ studentId: text(fd, "studentId"), sectionId: text(fd, "sectionId") }, actor), "Enrollment updated");
}

export async function addGuardianAction(_: FormState, fd: FormData) {
  return run((actor) => addGuardian({ studentId: text(fd, "studentId"), guardian: guardianFrom(fd) ?? {} }, actor), "Guardian linked");
}

export async function updateStudentAction(_: FormState, fd: FormData) {
  return run(
    (actor) => updateStudent({ studentId: text(fd, "studentId"), firstName: text(fd, "firstName"), lastName: text(fd, "lastName"), dateOfBirth: text(fd, "dateOfBirth"), gender: text(fd, "gender") }, actor),
    "Student updated",
  );
}

export async function setStudentStatusAction(_: FormState, fd: FormData) {
  return run((actor) => setStudentStatus({ studentId: text(fd, "studentId"), status: text(fd, "status") }, actor), "Status updated");
}

export type ImportResult = ({ ok: false; error: string } | ImportReport);

export async function importStudentsAction(csvText: string, sectionId: string, commit: boolean): Promise<ImportResult> {
  try {
    const actor = await requirePermission("student:write");
    const result = await importStudents(csvText, { sectionId: sectionId || undefined, commit }, actor);
    if (result.ok && result.committed) revalidatePath("/admin/students", "layout");
    return result;
  } catch (error) {
    return { ok: false, error: authFailure(error).error };
  }
}

export async function setGuardianConsentAction(_: FormState, fd: FormData) {
  const sms = text(fd, "sms") === "true";
  return run((actor) => setGuardianConsent({ studentId: text(fd, "studentId"), guardianId: text(fd, "guardianId"), sms, source: text(fd, "source") }, actor), sms ? "SMS alerts enabled" : "SMS alerts turned off");
}

export async function setGuardianAlertLocaleAction(_: FormState, fd: FormData) {
  return run((actor) => setGuardianAlertLocale({ studentId: text(fd, "studentId"), guardianId: text(fd, "guardianId"), locale: text(fd, "locale") }, actor), "Alert language saved");
}

export async function createGuardianInviteAction(_: InviteState, fd: FormData): Promise<InviteState> {
  try {
    const actor = await requirePermission("guardian:invite");
    const result = await createGuardianInvitation(text(fd, "guardianId"), actor);
    if (!result.ok) return { ok: false, message: result.error };
    await connectDb();
    const school = (await Institution.findOne({ _id: actor.institutionId }).lean()) as unknown as { name: string } | null;
    const link = `${await appOrigin()}/join/${result.token}`;
    revalidatePath("/admin/students", "layout");
    return {
      ok: true,
      message: "Link ready. It works once and expires in 7 days. Send it only to this guardian; it is not shown again.",
      link,
      shareText: `Assalamu alaikum. Follow your child's attendance, fees and results at ${school?.name ?? "our school"}: ${link}`,
    };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}
