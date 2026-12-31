import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { buildInitialPolicy } from "@schoolos/core";
import { AcademicYear, AttendanceSession, Assessment, Enrollment, Exam, ExamSeat, GradeLevel, InstitutionPolicy, Invoice, Payment, Room, Section, Student, Subject } from "@schoolos/db";
import { createStudent, enrollStudent, setStudentStatus } from "@/server/students";
import { examCandidates } from "@/server/candidates";
import { generateSeatingPlan, getSeatingPlan, seatingGaps } from "@/server/seating";
import { exportAdmitCardsPdf } from "@/server/exam-documents";
import { submitAttendance } from "@/server/attendance";
import { createFeePlan, generateInvoices, recordPayment } from "@/server/invoices";
import { applyPromotion } from "@/server/promotion";
import { todayInDhaka } from "@/server/dates";

// One school year in miniature, through the real services: enrol, exam, seat, admit cards, then people change.
let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const admin = { membershipId: oid(), institutionId: school, role: "ADMIN" };
let secA = "", secB = "", exam = "", room = "";
const id: Record<string, string> = {};

const seated = async () => (await getSeatingPlan(admin, exam)).flatMap((r) => r.seats.map((s) => s.roll)).sort();
const candidates = async () => (await examCandidates(school, exam)).students.map((s) => s.studentNumber).sort();
const cards = async () => { const r = await exportAdmitCardsPdf(admin, exam); return r.ok ? r.students : 0; };

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Student, Enrollment, ExamSeat, Room, Subject, Invoice, Payment].map((m) => m.syncIndexes()));
  await InstitutionPolicy.create({ institutionId: school, policy: buildInitialPolicy("bd-school", { calendar: { termsPerYear: 3, weekendDays: [] }, fees: { currency: "BDT", lateFee: { mode: "FLAT", flatMinor: 10000, graceDays: 2 }, scholarshipCapPercent: 50 } }), version: 1 });
  const year = await AcademicYear.create({ institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
  const level = await GradeLevel.create({ institutionId: school, name: "Class 6" });
  const a = await Section.create({ institutionId: school, academicYearId: year._id, gradeLevelId: level._id, name: "A" });
  const b = await Section.create({ institutionId: school, academicYearId: year._id, gradeLevelId: level._id, name: "B" });
  secA = String(a._id); secB = String(b._id);
  const math = await Subject.create({ institutionId: school, code: "MTH", name: "গণিত" });
  const e = await Exam.collection.insertOne({ _id: oid(), institutionId: school, name: "Mid", status: "ENTRY", resultVersion: 0, passRule: "ALL_SUBJECTS", academicYearId: year._id, gradeLevelId: level._id });
  exam = String(e.insertedId);
  await Assessment.create([secA, secB].map((s) => ({ institutionId: school, examId: exam, sectionId: s, subjectId: math._id, maxMarks: 100, date: "2026-12-14" })));
  room = String((await Room.create({ institutionId: school, name: "R1", nameKey: "r1", capacity: 12, rows: 3, columns: 4 }))._id);
  for (const [n, sec] of [["1", secA], ["2", secA], ["3", secB], ["4", secB]] as const) {
    const r = await createStudent({ studentNumber: n, firstName: `S${n}` }, sec, admin);
    if (!r.ok) throw new Error(r.error);
    id[n] = r.id;
  }
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("student lifecycle through exam documents", () => {
  it("seating, admit cards and the candidate list start identical", async () => {
    expect(await candidates()).toEqual(["1", "2", "3", "4"]);
    expect(await generateSeatingPlan(admin, exam, [room], true)).toEqual({ ok: true, seated: 4 });
    expect(await seated()).toEqual(["1", "2", "3", "4"]);
    expect(await cards()).toBe(4);
    expect(await seatingGaps(admin, exam)).toEqual({ stale: 0, unseated: 0 });
  });

  it("a withdrawn student leaves candidates, cards and the printed plan, and the gap is reported", async () => {
    expect(await setStudentStatus({ studentId: id["4"], status: "WITHDRAWN" }, admin)).toMatchObject({ ok: true, changed: true });
    expect(await candidates()).toEqual(["1", "2", "3"]);
    expect(await cards()).toBe(3);
    expect(await seated()).toEqual(["1", "2", "3"]);
    expect(await seatingGaps(admin, exam)).toEqual({ stale: 1, unseated: 0 });
  });

  it("a new enrolment is a candidate with no seat until the plan is made again", async () => {
    const r = await createStudent({ studentNumber: "5", firstName: "S5" }, secA, admin);
    if (!r.ok) throw new Error(r.error);
    id["5"] = r.id;
    expect(await candidates()).toEqual(["1", "2", "3", "5"]);
    expect(await cards()).toBe(4);
    expect(await seated()).toEqual(["1", "2", "3"]);
    expect(await seatingGaps(admin, exam)).toEqual({ stale: 1, unseated: 1 });
    expect(await generateSeatingPlan(admin, exam, [room], true)).toEqual({ ok: true, seated: 4 });
    expect(await seatingGaps(admin, exam)).toEqual({ stale: 0, unseated: 0 });
    expect(await seated()).toEqual(["1", "2", "3", "5"]);
  });

  it("a student moved to a section outside the exam drops out everywhere", async () => {
    const level = await GradeLevel.create({ institutionId: school, name: "Class 7" });
    const year = await AcademicYear.findOne({ institutionId: school }).lean() as unknown as { _id: unknown };
    const c = await Section.create({ institutionId: school, academicYearId: year._id, gradeLevelId: level._id, name: "C" });
    expect(await enrollStudent({ studentId: id["3"], sectionId: String(c._id) }, admin)).toMatchObject({ ok: true });
    expect(await candidates()).toEqual(["1", "2", "5"]);
    expect(await cards()).toBe(3);
    expect(await seated()).toEqual(["1", "2", "5"]);
    expect(await seatingGaps(admin, exam)).toEqual({ stale: 1, unseated: 0 });
  });

  it("another school sees none of it", async () => {
    const stranger = { membershipId: oid(), institutionId: other, role: "ADMIN" };
    expect((await examCandidates(other, exam)).students).toEqual([]);
    expect(await getSeatingPlan(stranger, exam)).toEqual([]);
    expect(await seatingGaps(stranger, exam)).toEqual({ stale: 0, unseated: 0 });
    expect(await exportAdmitCardsPdf(stranger, exam)).toMatchObject({ ok: false });
  });
});

// The same school keeps going: attendance, fees, then the year ends. Students 1, 2, 5 are in section A; 3 is in class 7; 4 is withdrawn.
describe("the same students through attendance, fees and promotion", () => {
  const accounts = { membershipId: oid(), institutionId: school, role: "ACCOUNTS" };
  const principal = { membershipId: oid(), institutionId: school, role: "PRINCIPAL" };
  const num = async (ids: unknown[]) => (await Student.find({ institutionId: school, _id: { $in: ids } }, "studentNumber").lean() as unknown as Array<{ studentNumber: string }>).map((x) => x.studentNumber).sort();

  it("attendance counts only the section's current students", async () => {
    const roster = (await Student.find({ institutionId: school, sectionId: secA, status: "ACTIVE" }, "_id").lean()) as unknown as Array<{ _id: unknown }>;
    const r = await submitAttendance({ sectionId: secA, date: todayInDhaka(), records: roster.map((x) => ({ studentId: String(x._id), status: "PRESENT" })) }, admin);
    expect(r.ok).toBe(true);
    const session = await AttendanceSession.findOne({ institutionId: school, sectionId: secA, date: todayInDhaka() }).lean() as unknown as { entries: Array<{ studentId: unknown }> };
    expect(await num(session.entries.map((m) => m.studentId))).toEqual(["1", "2", "5"]);
    // a withdrawn student, or one who moved to another section, is refused
    const bad = await submitAttendance({ sectionId: secA, date: todayInDhaka(), records: [{ studentId: id["4"], status: "PRESENT" }], correctionReason: "check the roster again" }, admin);
    expect(bad.ok).toBe(false);
  });

  it("fees are billed to active students only, once per period, and a payment settles one invoice", async () => {
    const year = (await AcademicYear.findOne({ institutionId: school, isCurrent: true }).lean()) as unknown as { _id: unknown };
    const plan = await createFeePlan({ academicYearId: String(year._id), name: "Monthly", lines: [{ title: "Tuition", amountMinor: 100000 }] }, accounts);
    if (!plan.ok) throw new Error(plan.error);
    const gen = await generateInvoices({ planId: plan.id, period: "2026-12", dueDate: "2026-12-31" }, accounts);
    expect(gen).toEqual({ ok: true, created: 4, skipped: 0 });
    const billed = (await Invoice.find({ institutionId: school, period: "2026-12" }, "studentId").lean()) as unknown as Array<{ studentId: unknown }>;
    expect(await num(billed.map((b) => b.studentId))).toEqual(["1", "2", "3", "5"]);
    expect(await generateInvoices({ planId: plan.id, period: "2026-12", dueDate: "2026-12-31" }, accounts)).toEqual({ ok: true, created: 0, skipped: 4 });
    const inv = (await Invoice.findOne({ institutionId: school, period: "2026-12", studentId: id["1"] }).lean()) as unknown as { _id: unknown };
    const paid = await recordPayment({ invoiceId: String(inv._id), amountMinor: 100000, method: "CASH", paidOn: todayInDhaka() }, accounts);
    expect(paid).toMatchObject({ ok: true, settled: true });
    expect(await Payment.countDocuments({ institutionId: school })).toBe(1);
  });

  it("year end moves students on without touching what was billed or marked, and empties the old exam", async () => {
    const [l6, l7] = await Promise.all(["Class 6", "Class 7"].map((n) => GradeLevel.findOne({ institutionId: school, name: n }).lean() as unknown as Promise<{ _id: unknown }>));
    await GradeLevel.updateOne({ _id: l6._id, institutionId: school }, { $set: { sortOrder: 6 } });
    await GradeLevel.updateOne({ _id: l7._id, institutionId: school }, { $set: { sortOrder: 7 } });
    const next = await AcademicYear.create({ institutionId: school, name: "2027", startsOn: "2027-01-01", endsOn: "2027-12-31" });
    const from = (await AcademicYear.findOne({ institutionId: school, isCurrent: true }).lean()) as unknown as { _id: unknown };
    const stay = await Section.create({ institutionId: school, academicYearId: next._id, gradeLevelId: l6._id, name: "A" });
    const up = await Section.create({ institutionId: school, academicYearId: next._id, gradeLevelId: l7._id, name: "A" });
    const res = await applyPromotion(principal, {
      fromYearId: String(from._id), toYearId: String(next._id), sectionId: secA, promoteSectionId: String(up._id), retainSectionId: String(stay._id),
      decisions: [{ studentId: id["1"], decision: "PROMOTE" }, { studentId: id["2"], decision: "RETAIN" }, { studentId: id["5"], decision: "WITHDRAW" }],
    });
    expect(res).toEqual({ ok: true, moved: 3 });
    const at = async (n: string) => (await Student.findOne({ institutionId: school, studentNumber: n }).lean()) as unknown as { status: string; sectionId?: unknown };
    expect(String((await at("1")).sectionId)).toBe(String(up._id));
    expect(String((await at("2")).sectionId)).toBe(String(stay._id));
    expect((await at("5")).status).toBe("WITHDRAWN");
    // history stays where it was: December invoices, the payment and today's attendance
    expect(await Invoice.countDocuments({ institutionId: school, period: "2026-12" })).toBe(4);
    expect(await Payment.countDocuments({ institutionId: school })).toBe(1);
    const kept = await AttendanceSession.findOne({ institutionId: school, sectionId: secA, date: todayInDhaka() }).lean() as unknown as { entries: unknown[] };
    expect(kept.entries).toHaveLength(3);
    // the 2026 exam no longer has these students as candidates
    expect(await candidates()).toEqual([]);
    expect(await getSeatingPlan(admin, exam)).toEqual([]);
  });

  it("a promoted student is billed in the new year, not the old one", async () => {
    const next = (await AcademicYear.findOne({ institutionId: school, name: "2027" }).lean()) as unknown as { _id: unknown };
    await AcademicYear.updateOne({ institutionId: school, isCurrent: true }, { $set: { isCurrent: false } });
    await AcademicYear.updateOne({ _id: next._id, institutionId: school }, { $set: { isCurrent: true } });
    const plan = await createFeePlan({ academicYearId: String(next._id), name: "Monthly 2027", lines: [{ title: "Tuition", amountMinor: 120000 }] }, accounts);
    if (!plan.ok) throw new Error(plan.error);
    expect(await generateInvoices({ planId: plan.id, period: "2027-01", dueDate: "2027-01-31" }, accounts)).toEqual({ ok: true, created: 2, skipped: 0 });
    const billed = (await Invoice.find({ institutionId: school, period: "2027-01" }, "studentId").lean()) as unknown as Array<{ studentId: unknown }>;
    expect(await num(billed.map((b) => b.studentId))).toEqual(["1", "2"]);
  });
});
