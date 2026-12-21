"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import type { Actor } from "@/server/auth";
import {
  approveSheet, createExam, openExam, returnSheet, saveMarks, setPassOverride, submitSheet, setPaperSchedule, syncPapers, updateAssessment, updateExamRules,
} from "@/server/exams";
import { assignInvigilator, removeInvigilator } from "@/server/invigilation";
import { clearSeatingPlan, generateSeatingPlan, moveCandidate, removeAccommodation, setAccommodation } from "@/server/seating";
import { createRoom } from "@/server/rooms";
import { decideCorrection, publishExam, requestCorrection } from "@/server/results";

export type FormState = { ok: boolean; message: string } | null;
type Outcome = { ok: true; message?: string } | { ok: false; error: string };
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

async function guard(permission: string, fn: (actor: Actor) => Promise<Outcome>, okMessage: string): Promise<FormState> {
  try {
    const actor = await requirePermission(permission);
    const res = await fn(actor);
    if (!res.ok) return { ok: false, message: res.error };
    revalidatePath("/admin/exams", "layout");
    return { ok: true, message: res.message ?? okMessage };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function createExamAction(_: FormState, fd: FormData) {
  return guard("exams:write", async (actor) => {
    const res = await createExam({ name: text(fd, "name"), term: text(fd, "term"), academicYearId: text(fd, "academicYearId"), gradeLevelId: text(fd, "gradeLevelId"), passRule: text(fd, "passRule") || "ALL_SUBJECTS" }, actor);
    return res.ok ? { ok: true as const, message: `Exam created with ${res.assessments} papers. Check full marks, then open it for marks entry.` } : res;
  }, "Exam created");
}

export async function updateAssessmentAction(_: FormState, fd: FormData) {
  return guard("exams:write", (actor) => updateAssessment({ assessmentId: text(fd, "assessmentId"), maxMarks: Number(text(fd, "maxMarks")), ...(text(fd, "date") ? { date: text(fd, "date") } : {}) }, actor), "Paper updated");
}

export async function setScheduleAction(_: FormState, fd: FormData) {
  return guard("exams:write", (actor) => setPaperSchedule({ assessmentId: text(fd, "assessmentId"), date: text(fd, "date"), startTime: text(fd, "startTime"), endTime: text(fd, "endTime") }, actor), "Schedule saved");
}

export async function openExamAction(_: FormState, fd: FormData) {
  return guard("exams:write", (actor) => openExam(text(fd, "examId"), actor), "Exam opened. Teachers can enter marks.");
}

export async function syncPapersAction(_: FormState, fd: FormData) {
  return guard("exams:write", async (actor) => {
    const res = await syncPapers(text(fd, "examId"), actor);
    return res.ok ? { ok: true as const, message: res.added ? `Added ${res.added} paper(s).` : "Papers are already up to date." } : res;
  }, "Papers synced");
}

export async function updateExamRulesAction(_: FormState, fd: FormData) {
  return guard("exams:publish", (actor) => updateExamRules(text(fd, "examId"), text(fd, "passRule"), actor), "Pass rule saved");
}

export async function setPassOverrideAction(_: FormState, fd: FormData) {
  return guard("exams:publish", (actor) => setPassOverride({ examId: text(fd, "examId"), studentId: text(fd, "studentId"), reason: text(fd, "reason"), remove: fd.get("remove") === "1" }, actor), "Saved");
}

// Called from the marks-entry client component with plain data (not a form).
export async function saveMarksAction(assessmentId: string, entries: Array<{ studentId: string; status: string; marks?: number }>): Promise<FormState> {
  return guard("exams:enter", async (actor) => {
    const res = await saveMarks({ assessmentId, entries }, actor);
    return res.ok ? { ok: true as const, message: `Saved ${res.saved} entries` } : res;
  }, "Saved");
}

export async function submitSheetAction(assessmentId: string): Promise<FormState> {
  return guard("exams:enter", (actor) => submitSheet(assessmentId, actor), "Submitted for approval");
}

export async function approveSheetAction(_: FormState, fd: FormData) {
  return guard("exams:approve", (actor) => approveSheet(text(fd, "assessmentId"), actor), "Sheet approved");
}

export async function returnSheetAction(_: FormState, fd: FormData) {
  return guard("exams:approve", (actor) => returnSheet({ assessmentId: text(fd, "assessmentId"), reason: text(fd, "reason") }, actor), "Sheet sent back");
}

export async function publishExamAction(_: FormState, fd: FormData) {
  return guard("exams:publish", async (actor) => {
    const res = await publishExam(text(fd, "examId"), actor);
    return res.ok ? { ok: true as const, message: `Published results for ${res.students} students.` } : res;
  }, "Published");
}

export async function requestCorrectionAction(_: FormState, fd: FormData) {
  return guard("exams:enter", (actor) => requestCorrection({
    assessmentId: text(fd, "assessmentId"), studentId: text(fd, "studentId"), status: text(fd, "status"),
    ...(text(fd, "status") === "PRESENT" ? { marks: Number(text(fd, "marks")) } : {}), reason: text(fd, "reason"),
  }, actor), "Correction sent for approval");
}

export async function decideCorrectionAction(_: FormState, fd: FormData) {
  return guard("exams:publish", async (actor) => {
    const res = await decideCorrection({ correctionId: text(fd, "correctionId"), approve: text(fd, "decision") === "approve", note: text(fd, "note") }, actor);
    return res.ok ? { ok: true as const, message: res.version ? `Approved. Result version ${res.version} published.` : "Rejected" } : res;
  }, "Done");
}

export async function generateSeatingAction(_: FormState, fd: FormData) {
  return guard("exams:write", async (actor) => {
    const roomIds = fd.getAll("roomIds").map(String);
    const audience = Object.fromEntries(roomIds.map((id) => [id, text(fd, `audience_${id}`)]));
    const res = await generateSeatingPlan(actor, text(fd, "examId"), roomIds, fd.get("separateSections") === "on", audience);
    return res.ok ? { ok: true as const, message: `Seated ${res.seated} candidate(s).` } : res;
  }, "Seating plan saved");
}

export async function moveSeatAction(_: FormState, fd: FormData) {
  return guard("exams:write", (actor) => moveCandidate(actor, text(fd, "examId"), text(fd, "studentNumber"), text(fd, "roomId"), Number(text(fd, "row")), Number(text(fd, "column"))), "Candidate moved");
}

export async function setAccommodationAction(_: FormState, fd: FormData) {
  return guard("exams:write", (actor) => setAccommodation(actor, text(fd, "examId"), text(fd, "studentNumber"), text(fd, "kind"), text(fd, "note")), "সংরক্ষিত");
}

export async function removeAccommodationAction(_: FormState, fd: FormData) {
  return guard("exams:write", (actor) => removeAccommodation(actor, text(fd, "examId"), text(fd, "accommodationId")), "মুছে ফেলা হয়েছে");
}

/** Add a room from the seating page. Seats = rows x columns unless a smaller capacity is given. */
export async function createSeatingRoomAction(_: FormState, fd: FormData) {
  return guard("rooms:write", (actor) => {
    const rows = Number(text(fd, "rows")), columns = Number(text(fd, "columns"));
    const capacity = text(fd, "capacity") || (rows > 0 && columns > 0 ? String(rows * columns) : "");
    return createRoom(actor, { name: text(fd, "name"), number: "", building: text(fd, "building"), floor: "", capacity, rows: text(fd, "rows"), columns: text(fd, "columns"), facilities: [], caretakerMembershipId: "" });
  }, "কক্ষ যোগ হয়েছে");
}

export async function clearSeatingAction(_: FormState, fd: FormData) {
  return guard("exams:write", (actor) => clearSeatingPlan(actor, text(fd, "examId")), "Seating plan cleared");
}

export async function assignInvigilatorAction(_: FormState, fd: FormData) {
  const [date = "", startTime = "", endTime = ""] = text(fd, "slot").split("|");
  return guard("exams:write", (actor) => assignInvigilator(actor, { examId: text(fd, "examId"), roomId: text(fd, "roomId"), membershipId: text(fd, "membershipId"), date, startTime, endTime }), "Invigilator assigned");
}

export async function removeInvigilatorAction(_: FormState, fd: FormData) {
  return guard("exams:write", (actor) => removeInvigilator(actor, text(fd, "examId"), text(fd, "dutyId")), "Duty removed");
}
