import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { buildInitialPolicy } from "@schoolos/core";
import { AuditEvent, GradeLevel, Institution, InstitutionPolicy, Invoice, Payment, Section, Student } from "@schoolos/db";
import { todayInDhaka } from "@/server/dates";
import { exportArrearsCsv, studentStatement } from "@/server/invoices";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const as = (institutionId: mongoose.Types.ObjectId) => ({ membershipId: oid(), institutionId, role: "ACCOUNTS" });
const daysAgo = (n: number) => new Date(Date.parse(`${todayInDhaka()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
let schoolA: mongoose.Types.ObjectId;
let schoolB: mongoose.Types.ObjectId;
let evil: mongoose.Types.ObjectId;
let plain: mongoose.Types.ObjectId;
let foreign: mongoose.Types.ObjectId;
let n = 0;
const invoice = (institutionId: mongoose.Types.ObjectId, studentId: mongoose.Types.ObjectId, dueDate: string, over: Record<string, unknown> = {}) =>
  Invoice.create({ institutionId, invoiceNumber: `INV-${++n}`, studentId, planId: oid(), period: "2026-11", lines: [{ title: "Tuition", amountMinor: 150000 }], subtotalMinor: 150000, dueDate, ...over });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Invoice, Payment].map((m) => m.syncIndexes()));
  schoolA = (await Institution.create({ name: "Nur Madrasa", slug: "nur-fs" }))._id;
  schoolB = (await Institution.create({ name: "Other School", slug: "other-fs" }))._id;
  for (const id of [schoolA, schoolB]) await InstitutionPolicy.create({ institutionId: id, policy: buildInitialPolicy("bd-school", { calendar: { termsPerYear: 3, weekendDays: [] } }) });
  const level = await GradeLevel.create({ institutionId: schoolA, name: "Class 6", order: 6 });
  const section = await Section.create({ institutionId: schoolA, academicYearId: oid(), gradeLevelId: level._id, name: "B" });
  const kids = await Student.create([
    { institutionId: schoolA, studentNumber: "101", firstName: '=HYPERLINK("http://x")', lastName: "Evil", sectionId: section._id },
    { institutionId: schoolA, studentNumber: "102", firstName: "Plain", lastName: "Child" },
    { institutionId: schoolB, studentNumber: "101", firstName: "Foreign" },
  ]);
  [evil, plain, foreign] = kids.map((k: { _id: unknown }) => k._id);
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("arrears export", () => {
  it("lists only overdue unpaid invoices of this school, with spreadsheet-safe cells", async () => {
    await invoice(schoolA, evil, daysAgo(10)); // overdue
    await invoice(schoolA, plain, daysAgo(3), { paidMinor: 50000 }); // overdue, part paid
    await invoice(schoolA, plain, daysAgo(-5), { period: "2026-12" }); // not due yet
    await invoice(schoolA, plain, daysAgo(20), { period: "2026-10", status: "PAID", paidMinor: 150000 });
    await invoice(schoolA, plain, daysAgo(20), { period: "2026-09", status: "VOID" });
    await invoice(schoolB, foreign, daysAgo(30)); // another school
    const { csv, rows, truncated } = await exportArrearsCsv(as(schoolA));
    expect(rows).toBe(2);
    expect(truncated).toBe(false);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("Student no.,Student,Class,Invoice,Period,Due date,Effective due date,Days overdue,Total (BDT),Paid (BDT),Balance (BDT)");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("'=HYPERLINK"); // formula neutralised
    expect(lines[1]).not.toMatch(/,=HYPERLINK|,"=HYPERLINK/);
    expect(lines[1]).toContain("Class 6 B");
    expect(lines[1]).toContain(",10,1500.00,0.00,1500.00");
    expect(lines[2]).toContain(",3,1500.00,500.00,1000.00");
    expect(csv).not.toContain("Foreign");
  });

  it("is audited on every download", async () => {
    await exportArrearsCsv(as(schoolA));
    expect(await AuditEvent.countDocuments({ institutionId: schoolA, action: "ARREARS_EXPORTED" })).toBe(2);
    expect(await AuditEvent.countDocuments({ institutionId: schoolB, action: "ARREARS_EXPORTED" })).toBe(0);
  });
});

describe("student statement", () => {
  it("totals invoices and lists payments, leaving voided invoices out", async () => {
    const inv = (await Invoice.findOne({ institutionId: schoolA, studentId: plain, status: "OPEN", period: "2026-11" }).lean()) as unknown as { _id: mongoose.Types.ObjectId };
    await Payment.create({ institutionId: schoolA, invoiceId: inv._id, studentId: plain, amountMinor: 50000, method: "CASH", paidOn: daysAgo(2), receiptNumber: "R-000001" });
    const st = await studentStatement(as(schoolA), String(plain));
    expect(st).toMatchObject({ currency: "BDT", student: { number: "102", name: "Plain Child" } });
    expect(st!.invoices).toHaveLength(3); // overdue, not-yet-due, paid; the void one is excluded
    expect(st!.totals).toMatchObject({ totalMinor: 450000, paidMinor: 200000, balanceMinor: 250000, overdueMinor: 100000 });
    expect(st!.invoices.flatMap((i) => i.payments.map((p) => p.receiptNumber))).toEqual(["R-000001"]);
  });

  it("is school-scoped and rejects bad ids", async () => {
    expect(await studentStatement(as(schoolB), String(plain))).toBeNull();
    expect(await studentStatement(as(schoolA), String(foreign))).toBeNull();
    expect(await studentStatement(as(schoolA), "not-an-id")).toBeNull();
    expect(await studentStatement(as(schoolA), '{"$ne":null}')).toBeNull();
  });
});
