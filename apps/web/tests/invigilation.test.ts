import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Assessment, AuditEvent, Exam, ExamSeat, InAppNotice, InvigilationDuty, Membership } from "@schoolos/db";
import { assignInvigilator, getDuties, removeInvigilator } from "@/server/invigilation";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const as = (role: string, institutionId = school) => ({ institutionId, membershipId: oid(), role });
const principal = as("PRINCIPAL"), teacher = as("TEACHER"), foreign = as("PRINCIPAL", other);
let exam = oid(), exam2 = oid(), room = oid(), unseated = oid(), t1 = oid(), t2 = oid(), guardian = oid(), foreignT = oid();
const S = (e: unknown, extra = {}) => ({ examId: String(e), roomId: String(room), membershipId: String(t1), date: "2026-12-01", startTime: "10:00", endTime: "12:00", ...extra });

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await InvigilationDuty.syncIndexes(); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([Exam, Assessment, ExamSeat, InvigilationDuty, Membership, AuditEvent, InAppNotice].map((m) => m.collection.deleteMany({})));
  exam = oid(); exam2 = oid(); room = oid(); unseated = oid(); t1 = oid(); t2 = oid(); guardian = oid(); foreignT = oid();
  for (const [id, status] of [[exam, "ENTRY"], [exam2, "ENTRY"]] as const) {
    await Exam.collection.insertOne({ _id: id, institutionId: school, name: `E${String(id).slice(-6)}`, status });
    await Assessment.collection.insertOne({ _id: oid(), institutionId: school, examId: id, sectionId: oid(), subjectId: oid(), maxMarks: 100, date: "2026-12-01", startTime: "10:00", endTime: "12:00" });
    await ExamSeat.collection.insertOne({ institutionId: school, examId: id, roomId: room, studentId: oid(), row: 1, column: 1 });
  }
  await Membership.collection.insertMany([
    { _id: t1, institutionId: school, clerkUserId: "t1", role: "TEACHER", active: true },
    { _id: t2, institutionId: school, clerkUserId: "t2", role: "TEACHER", active: true },
    { _id: guardian, institutionId: school, clerkUserId: "g", role: "GUARDIAN", active: true },
    { _id: foreignT, institutionId: other, clerkUserId: "f", role: "TEACHER", active: true },
  ]);
});

describe("invigilators", () => {
  it("assigns, audits, lists with names; teachers and other schools denied", async () => {
    expect((await assignInvigilator(principal, S(exam))).ok).toBe(true);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "INVIGILATOR_ASSIGNED" })).toBe(1);
    expect((await getDuties(principal, String(exam))).duties.length).toBe(1);
    expect((await assignInvigilator(teacher, S(exam, { membershipId: String(t2) }))).ok).toBe(false);
    expect((await assignInvigilator(foreign, S(exam, { membershipId: String(foreignT) }))).ok).toBe(false);
    expect((await getDuties(teacher, String(exam))).duties).toEqual([]);
    expect((await getDuties(foreign, String(exam))).duties).toEqual([]);
  });
  it("tells the person on assign and on removal, never about their own action, and a refused change tells nobody", async () => {
    expect((await assignInvigilator(principal, S(exam, { membershipId: String(guardian) }))).ok).toBe(false);
    expect(await InAppNotice.countDocuments({ institutionId: school })).toBe(0);
    expect((await assignInvigilator(principal, S(exam))).ok).toBe(true);
    const note = (await InAppNotice.findOne({ institutionId: school, recipientMembershipId: t1 }).lean()) as unknown as { kind: string; title: string; entityId: unknown };
    expect(note).toMatchObject({ kind: "DUTY_ASSIGNED", title: "2026-12-01 10:00-12:00" });
    expect(String(note.entityId)).toBe(String(exam));
    const duty = (await InvigilationDuty.findOne({ institutionId: school }).lean()) as unknown as { _id: unknown };
    expect((await removeInvigilator(principal, String(exam), String(duty._id))).ok).toBe(true);
    expect(await InAppNotice.countDocuments({ institutionId: school, recipientMembershipId: t1, kind: "DUTY_REMOVED" })).toBe(1);
    const self = { institutionId: school, membershipId: t1, role: "PRINCIPAL" };
    expect((await assignInvigilator(self, S(exam))).ok).toBe(true); // assigns themselves: no note
    expect(await InAppNotice.countDocuments({ institutionId: school, kind: "DUTY_ASSIGNED" })).toBe(1);
  });
  it("refuses bad ids, guardians, other-school staff, unseated rooms, and slots that are not paper times", async () => {
    expect((await assignInvigilator(principal, S(exam, { roomId: "x" }))).ok).toBe(false);
    expect((await assignInvigilator(principal, S(exam, { membershipId: String(guardian) }))).ok).toBe(false);
    expect((await assignInvigilator(principal, S(exam, { membershipId: String(foreignT) }))).ok).toBe(false);
    expect((await assignInvigilator(principal, S(exam, { roomId: String(unseated) }))).ok).toBe(false);
    expect((await assignInvigilator(principal, S(exam, { startTime: "10:30" }))).ok).toBe(false);
    expect(await InvigilationDuty.countDocuments({ institutionId: school })).toBe(0);
  });
  it("one person cannot hold overlapping duties, even across exams; sharing a room is fine", async () => {
    expect((await assignInvigilator(principal, S(exam))).ok).toBe(true);
    expect((await assignInvigilator(principal, S(exam))).ok).toBe(false); // duplicate
    expect((await assignInvigilator(principal, S(exam2))).ok).toBe(false); // same person, same time, other exam
    expect((await assignInvigilator(principal, S(exam, { membershipId: String(t2) }))).ok).toBe(true);
  });
  it("two identical requests racing: one wins", async () => {
    const r = await Promise.all([assignInvigilator(principal, S(exam)), assignInvigilator(principal, S(exam))]);
    expect(r.filter((x) => x.ok).length).toBe(1);
    expect(await InvigilationDuty.countDocuments({ institutionId: school })).toBe(1);
  });
  it("removes a duty with audit; other schools cannot; published exams are locked", async () => {
    await assignInvigilator(principal, S(exam));
    const duty = (await InvigilationDuty.findOne({ institutionId: school }).lean()) as unknown as { _id: unknown };
    expect((await removeInvigilator(foreign, String(exam), String(duty._id))).ok).toBe(false);
    await Exam.collection.updateOne({ _id: exam }, { $set: { status: "PUBLISHED" } });
    expect((await removeInvigilator(principal, String(exam), String(duty._id))).ok).toBe(false);
    expect((await assignInvigilator(principal, S(exam, { membershipId: String(t2) }))).ok).toBe(false);
    await Exam.collection.updateOne({ _id: exam }, { $set: { status: "ENTRY" } });
    expect((await removeInvigilator(principal, String(exam), String(duty._id))).ok).toBe(true);
    expect((await removeInvigilator(principal, String(exam), String(duty._id))).ok).toBe(false);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "INVIGILATOR_REMOVED" })).toBe(1);
  });
});
