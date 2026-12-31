import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { buildInitialPolicy } from "@schoolos/core";
import { AcademicYear, Application, Assessment, Guardian, GradeLevel, InstitutionPolicy, Invoice, Section } from "@schoolos/db";
import { changeStatus, convertApplication, createApplication } from "@/server/admissions";
import { submitAttendance } from "@/server/attendance";
import { createFeePlan, generateInvoices, recordPayment } from "@/server/invoices";
import { approveSheet, createExam, openExam, saveMarks, submitSheet } from "@/server/exams";
import { publishExam } from "@/server/results";
import { createSubject, mapSubjectToClass } from "@/server/subjects";
import { setStudentStatus } from "@/server/students";
import { getChildAttendance, getChildInvoices, getChildResults, listMyChildren } from "@/server/guardian";
import { todayInDhaka } from "@/server/dates";

// What each parent sees as the school runs: admission, attendance, fees, results. Each parent must see only their own child.
let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const staff = (role: string) => ({ institutionId: school, membershipId: oid(), role });
const principal = staff("PRINCIPAL"), admin = staff("ADMIN"), accounts = staff("ACCOUNTS"), coordinator = staff("ACADEMIC_COORDINATOR");
const parent = { amin: { institutionId: school, membershipId: oid(), role: "GUARDIAN" }, bilal: { institutionId: school, membershipId: oid(), role: "GUARDIAN" } };
const kid: Record<string, string> = {};
let exam = "";

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Application.syncIndexes();
  await InstitutionPolicy.create({ institutionId: school, policy: buildInitialPolicy("bd-school", { calendar: { termsPerYear: 3, weekendDays: [] }, fees: { currency: "BDT", lateFee: { mode: "NONE" }, scholarshipCapPercent: 50 } }), version: 1 });
  const year = await AcademicYear.create({ institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
  const level = await GradeLevel.create({ institutionId: school, name: "Class 6" });
  const sec = await Section.create({ institutionId: school, academicYearId: year._id, gradeLevelId: level._id, name: "A" });
  const subject = await createSubject({ code: "MATH", name: "Mathematics", isCore: true }, principal);
  if (!subject.ok) throw new Error(subject.error);
  await mapSubjectToClass({ gradeLevelId: String(level._id), subjectId: subject.id, defaultMaxMarks: 100 }, principal);
  for (const [first, phone, who] of [["Amin", "01711111111", "amin"], ["Bilal", "01722222222", "bilal"]] as const) {
    await createApplication({ firstName: first, lastName: "Khan", gradeLevelId: String(level._id), guardian: { fullName: `Parent of ${first}`, phone } }, principal);
    const app = (await Application.findOne({ institutionId: school, firstName: first }).lean()) as unknown as { _id: unknown };
    await changeStatus({ applicationId: String(app._id), status: "SHORTLISTED" }, principal);
    await changeStatus({ applicationId: String(app._id), status: "ACCEPTED" }, principal);
    const res = await convertApplication({ applicationId: String(app._id), studentNumber: who === "amin" ? "1" : "2", sectionId: String(sec._id) }, principal);
    if (!res.ok) throw new Error(res.error);
    kid[who] = res.studentId;
    // Joining the invitation links the login to the guardian record; do the same here.
    const linked = await Guardian.updateOne({ institutionId: school, "studentLinks.studentId": res.studentId }, { $set: { membershipId: parent[who].membershipId } });
    if (linked.modifiedCount !== 1) throw new Error("guardian record was not created by the conversion");
  }
  Object.assign(kid, { year: String(year._id), level: String(level._id), sec: String(sec._id), subject: subject.id });
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("what each parent sees", () => {
  it("admission links each parent to their own child only", async () => {
    expect((await listMyChildren(parent.amin)).children.map((c) => c.name)).toEqual(["Amin Khan"]);
    expect((await listMyChildren(parent.bilal)).children.map((c) => c.name)).toEqual(["Bilal Khan"]);
    expect((await listMyChildren({ ...parent.amin, institutionId: other })).children).toEqual([]);
  });

  it("attendance shows only the parent's own child", async () => {
    const r = await submitAttendance({ sectionId: kid.sec, date: todayInDhaka(), records: [{ studentId: kid.amin, status: "PRESENT" }, { studentId: kid.bilal, status: "ABSENT", note: "Fever, called mother" }] }, admin);
    expect(r.ok).toBe(true);
    expect((await getChildAttendance(parent.amin, kid.amin))?.summary).toMatchObject({ present: 1, absent: 0 });
    expect((await getChildAttendance(parent.bilal, kid.bilal))?.summary).toMatchObject({ present: 0, absent: 1 });
    expect(await getChildAttendance(parent.amin, kid.bilal)).toBeNull();
    expect(await getChildAttendance(parent.bilal, "not-an-id")).toBeNull();
    expect(JSON.stringify(await getChildAttendance(parent.bilal, kid.bilal))).not.toContain("Fever"); // teacher notes stay internal
  });

  it("fees: each parent sees their own invoice, and a payment shows as paid", async () => {
    const plan = await createFeePlan({ academicYearId: kid.year, name: "Monthly", lines: [{ title: "Tuition", amountMinor: 150000 }] }, accounts);
    if (!plan.ok) throw new Error(plan.error);
    expect(await generateInvoices({ planId: plan.id, period: "2026-12", dueDate: "2026-12-31" }, accounts)).toEqual({ ok: true, created: 2, skipped: 0 });
    const mine = await getChildInvoices(parent.amin, kid.amin);
    expect(mine).toHaveLength(1);
    expect(mine?.[0]).toMatchObject({ period: "2026-12", totalMinor: 150000, balanceMinor: 150000 });
    expect(await getChildInvoices(parent.amin, kid.bilal)).toBeNull();
    const inv = (await Invoice.findOne({ institutionId: school, studentId: kid.amin }).lean()) as unknown as { _id: unknown };
    expect(await recordPayment({ invoiceId: String(inv._id), amountMinor: 150000, method: "CASH", paidOn: todayInDhaka() }, accounts)).toMatchObject({ ok: true, settled: true });
    expect((await getChildInvoices(parent.amin, kid.amin))?.[0]).toMatchObject({ balanceMinor: 0 });
    expect((await getChildInvoices(parent.bilal, kid.bilal))?.[0]).toMatchObject({ balanceMinor: 150000 });
  });

  it("results appear only after publishing, and only the parent's own child's row", async () => {
    const made = await createExam({ name: "Annual", academicYearId: kid.year, gradeLevelId: kid.level }, principal);
    if (!made.ok) throw new Error(made.error);
    exam = made.id;
    await openExam(exam, principal);
    const paper = String(((await Assessment.findOne({ institutionId: school, examId: exam }).lean()) as unknown as { _id: unknown })._id);
    await saveMarks({ assessmentId: paper, entries: [{ studentId: kid.amin, status: "PRESENT", marks: 88 }, { studentId: kid.bilal, status: "PRESENT", marks: 41 }] }, coordinator);
    await submitSheet(paper, coordinator);
    await approveSheet(paper, principal);
    expect(await getChildResults(parent.amin, kid.amin)).toEqual([]); // approved but not published
    expect(await publishExam(exam, principal)).toMatchObject({ ok: true, students: 2 });
    const a = await getChildResults(parent.amin, kid.amin);
    expect(a).toHaveLength(1);
    expect(a?.[0].result).toMatchObject({ studentId: kid.amin, studentNumber: "1" });
    expect(JSON.stringify(a)).not.toContain(kid.bilal);
    expect(await getChildResults(parent.amin, kid.bilal)).toBeNull();
    expect((await getChildResults(parent.bilal, kid.bilal))?.[0].result).toMatchObject({ studentNumber: "2" });
  });

  it("when a child leaves, the parent still sees the history but only their own", async () => {
    expect(await setStudentStatus({ studentId: kid.bilal, status: "WITHDRAWN" }, principal)).toMatchObject({ ok: true });
    const list = (await listMyChildren(parent.bilal)).children;
    expect(list.map((c) => [c.name, c.status])).toEqual([["Bilal Khan", "WITHDRAWN"]]);
    expect((await getChildResults(parent.bilal, kid.bilal))).toHaveLength(1);
    expect((await getChildInvoices(parent.bilal, kid.bilal))).toHaveLength(1);
    expect(await getChildResults(parent.bilal, kid.amin)).toBeNull();
    expect((await listMyChildren(parent.amin)).children.map((c) => c.status)).toEqual(["ACTIVE"]);
  });
});
