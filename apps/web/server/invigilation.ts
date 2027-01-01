import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { can, dutyClash, dutyInputSchema, dutySlots } from "@schoolos/core";
import { Assessment, AuditEvent, Exam, ExamSeat, InvigilationDuty, Membership, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { addNotice } from "./inapp";
import { listCaretakers } from "./rooms";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const isId = (v: unknown) => mongoose.isObjectIdOrHexString(v);
type Duty = { _id: unknown; examId: unknown; roomId: unknown; membershipId: unknown; date: string; startTime: string; endTime: string };
const plain = (d: Duty) => ({ id: String(d._id), roomId: String(d.roomId), membershipId: String(d.membershipId), date: d.date, startTime: d.startTime, endTime: d.endTime });

async function audit(txn: ClientSession | null, actor: Actor, action: string, examId: unknown, metadata: Record<string, unknown>) {
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action, entityType: "Exam", entityId: String(examId), metadata }], txn ? { session: txn } : {});
}

/** Assign one person to watch one seated room in one of the exam's timed slots. */
export async function assignInvigilator(actor: Actor, input: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "exams:write")) return fail("You cannot assign invigilators.");
  const parsed = dutyInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  const d = parsed.data;
  const { institutionId } = actor;
  const exam = (await Exam.findOne({ _id: d.examId, institutionId }).lean()) as unknown as { status: string } | null;
  if (!exam) return fail("Exam not found");
  if (exam.status === "PUBLISHED") return fail("A published exam cannot change duties");
  const papers = (await Assessment.find({ institutionId, examId: d.examId }).lean()) as unknown as Array<{ date?: string; startTime?: string; endTime?: string }>;
  if (!dutySlots(papers).some((s) => s.date === d.date && s.startTime === d.startTime && s.endTime === d.endTime)) return fail("Choose one of this exam's paper times.");
  if (!(await ExamSeat.exists({ institutionId, examId: d.examId, roomId: d.roomId }))) return fail("That room has no seated candidates for this exam.");
  const member = await Membership.exists({ _id: d.membershipId, institutionId, active: true, role: { $nin: ["GUARDIAN", "STUDENT"] } });
  if (!member) return fail("Choose an active staff member of this school.");
  // The same person cannot be on two overlapping duties anywhere in this school, in this or another exam.
  const theirs = (await InvigilationDuty.find({ institutionId, membershipId: d.membershipId, date: d.date }).lean()) as unknown as Duty[];
  const clash = dutyClash(theirs.map(plain), d);
  if (clash) return fail(`This person is already on duty ${clash.startTime}-${clash.endTime} that day.`);
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      await InvigilationDuty.create([{ institutionId, examId: d.examId, roomId: d.roomId, membershipId: d.membershipId, date: d.date, startTime: d.startTime, endTime: d.endTime }], txn ? { session: txn } : {});
      await audit(txn, actor, "INVIGILATOR_ASSIGNED", d.examId, { roomId: d.roomId, membershipId: d.membershipId, date: d.date, startTime: d.startTime, endTime: d.endTime });
      await addNotice(txn, actor, d.membershipId, "DUTY_ASSIGNED", d.examId, `${d.date} ${d.startTime}-${d.endTime}`);
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return fail("That person is already assigned to this room and time.");
    throw e;
  }
  return { ok: true };
}

export async function removeInvigilator(actor: Actor, examId: unknown, dutyId: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "exams:write")) return fail("You cannot remove invigilators.");
  if (!isId(examId) || !isId(dutyId)) return fail("Duty not found");
  const { institutionId } = actor;
  const exam = (await Exam.findOne({ _id: examId, institutionId }).lean()) as unknown as { status: string } | null;
  if (!exam) return fail("Exam not found");
  if (exam.status === "PUBLISHED") return fail("A published exam cannot change duties");
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
    const gone = (await InvigilationDuty.findOneAndDelete({ _id: dutyId, institutionId, examId }, txn ? { session: txn } : {}).lean()) as unknown as Duty | null;
    if (!gone) return fail("Duty not found");
    await audit(txn, actor, "INVIGILATOR_REMOVED", examId, { roomId: String(gone.roomId), membershipId: String(gone.membershipId), date: gone.date, startTime: gone.startTime, endTime: gone.endTime });
    await addNotice(txn, actor, gone.membershipId, "DUTY_REMOVED", examId, `${gone.date} ${gone.startTime}-${gone.endTime}`);
    return { ok: true };
  });
}

export type DutyView = ReturnType<typeof plain> & { name: string };
export type DutyData = { slots: Array<{ date: string; startTime: string; endTime: string }>; duties: DutyView[]; staff: Array<{ membershipId: string; name: string }> };

export async function getDuties(actor: Actor, examId: unknown): Promise<DutyData> {
  const empty = { slots: [], duties: [], staff: [] };
  if (!can(actor.role, "exams:write") || !isId(examId)) return empty;
  const { institutionId } = actor;
  const [papers, rows, staff] = await Promise.all([
    Assessment.find({ institutionId, examId }).lean() as unknown as Promise<Array<{ date?: string; startTime?: string; endTime?: string }>>,
    InvigilationDuty.find({ institutionId, examId }).sort({ date: 1, startTime: 1 }).lean() as unknown as Promise<Duty[]>,
    listCaretakers(actor),
  ]);
  const names = new Map(staff.map((s) => [s.membershipId, s.name ?? s.role]));
  return {
    slots: dutySlots(papers),
    duties: rows.map((r) => ({ ...plain(r), name: names.get(String(r.membershipId)) ?? "Staff" })),
    staff: staff.map((s) => ({ membershipId: s.membershipId, name: s.name ?? s.role })),
  };
}
