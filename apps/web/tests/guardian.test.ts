import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Guardian, Student } from "@schoolos/db";
import { listMyChildren } from "@/server/guardian";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const schoolA = oid();
const schoolB = oid();
const memA = oid();
const memB = oid();
let kidA: mongoose.Types.ObjectId;
let kidB: mongoose.Types.ObjectId;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Guardian, Student].map((m) => m.syncIndexes()));
  const kids = await Student.create([
    { institutionId: schoolA, studentNumber: "1", firstName: "Amin" },
    { institutionId: schoolA, studentNumber: "2", firstName: "Bilal" },
    { institutionId: schoolB, studentNumber: "1", firstName: "Other School Kid" },
  ]);
  kidA = kids[0]._id;
  kidB = kids[1]._id;
  await Guardian.create([
    { institutionId: schoolA, fullName: "Parent A", phone: "01700000001", membershipId: memA, studentLinks: [{ studentId: kidA, relationship: "Father" }] },
    { institutionId: schoolA, fullName: "Parent B", phone: "01700000002", membershipId: memB, studentLinks: [{ studentId: kidB, relationship: "Mother" }] },
    // Link points at a student in another school: must never resolve.
    { institutionId: schoolB, fullName: "Cross", phone: "01700000003", membershipId: oid(), studentLinks: [{ studentId: kidA, relationship: "Uncle" }] },
  ]);
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("listMyChildren", () => {
  it("returns only the linked children", async () => {
    const r = await listMyChildren({ membershipId: memA, institutionId: schoolA, role: "GUARDIAN" });
    expect(r.children.map((c) => c.name)).toEqual(["Amin"]);
    const b = await listMyChildren({ membershipId: memB, institutionId: schoolA, role: "GUARDIAN" });
    expect(b.children.map((c) => c.name)).toEqual(["Bilal"]);
  });
  it("never crosses schools, and a membership with no guardian record sees nothing", async () => {
    const cross = await listMyChildren({ membershipId: memA, institutionId: schoolB, role: "GUARDIAN" });
    expect(cross.children).toEqual([]);
    const none = await listMyChildren({ membershipId: oid(), institutionId: schoolA, role: "GUARDIAN" });
    expect(none.children).toEqual([]);
  });
});

import { AttendanceSession, Exam, Invoice, ResultSnapshot } from "@schoolos/db";
import { getChildAttendance, getChildInvoices, getChildResults } from "@/server/guardian";

describe("per-child reads", () => {
  const a = { membershipId: memA, institutionId: schoolA, role: "GUARDIAN" };
  const examId = oid();

  beforeAll(async () => {
    await Promise.all([AttendanceSession, Invoice, Exam, ResultSnapshot].map((m) => m.syncIndexes()));
    await AttendanceSession.create({
      institutionId: schoolA, sectionId: oid(), date: "2026-01-05", status: "ACTIVE", recordedByMembershipId: oid(),
      entries: [{ studentId: kidA, status: "ABSENT", note: "internal note" }, { studentId: kidB, status: "PRESENT" }],
    });
    await Invoice.create({
      institutionId: schoolA, invoiceNumber: "INV-1", studentId: kidB, planId: oid(), period: "2026-01",
      lines: [{ title: "Tuition", amountMinor: 100000 }], subtotalMinor: 100000, dueDate: "2026-01-10",
    });
    await Exam.collection.insertOne({ _id: examId, institutionId: schoolA, name: "Mid", status: "PUBLISHED", resultVersion: 1, passRule: "ALL", academicYearId: oid(), gradeLevelId: oid() });
    await ResultSnapshot.create({
      institutionId: schoolA, examId, version: 1, examName: "Mid", scheme: {},
      results: [{ studentId: String(kidA), grade: "A", percent: 90, overridden: true, overrideReason: "internal: principal note" }, { studentId: String(kidB), grade: "B", percent: 70 }],
    });
  });

  it("results: only the latest version, and never the staff override reason", async () => {
    const ex2 = oid();
    await Exam.collection.insertOne({ _id: ex2, institutionId: schoolA, name: "Final", status: "PUBLISHED", resultVersion: 2, passRule: "ALL", academicYearId: oid(), gradeLevelId: oid() });
    const rows = (grade: string) => [{ studentId: String(kidA), grade, percent: 50 }, { studentId: String(kidB), grade: "Z", percent: 10 }];
    await ResultSnapshot.create({ institutionId: schoolA, examId: ex2, version: 1, examName: "Final", scheme: {}, results: rows("OLD") });
    await ResultSnapshot.create({ institutionId: schoolA, examId: ex2, version: 2, examName: "Final", scheme: {}, results: rows("NEW") });
    const r = (await getChildResults(a, String(kidA))) ?? [];
    const final = r.filter((x) => x.name === "Final");
    expect(final).toHaveLength(1);
    expect(final[0]).toMatchObject({ version: 2, result: { grade: "NEW" } });
    expect(JSON.stringify(r)).not.toContain("internal: principal note");
    expect(JSON.stringify(r)).not.toContain("overrideReason");
    await Exam.collection.deleteOne({ _id: ex2 });
  });

  it("attendance: own child only, no teacher notes", async () => {
    const r = await getChildAttendance(a, String(kidA));
    expect(r?.days).toEqual([{ date: "2026-01-05", status: "ABSENT" }]);
    expect(JSON.stringify(r)).not.toContain("internal note");
    expect(await getChildAttendance(a, String(kidB))).toBeNull(); // another guardian's child
    expect(await getChildAttendance(a, "junk")).toBeNull();
  });

  it("invoices and results are refused for a child that is not linked", async () => {
    expect(await getChildInvoices(a, String(kidB))).toBeNull();
    expect(await getChildResults(a, String(kidB))).toBeNull();
    const b = { membershipId: memB, institutionId: schoolA, role: "GUARDIAN" };
    expect((await getChildInvoices(b, String(kidB)))?.[0]).toMatchObject({ number: "INV-1", balanceMinor: 100000 });
  });

  it("results: only the one child's row leaves the service", async () => {
    const r = await getChildResults(a, String(kidA));
    expect(r).toHaveLength(1);
    expect(JSON.stringify(r)).not.toContain(String(kidB));
    expect(r?.[0].result).toMatchObject({ grade: "A" });
  });
});

import { AuditEvent } from "@schoolos/db";
import { getMySmsConsent, setMySmsConsent } from "@/server/guardian";
import { setGuardianConsent } from "@/server/students";

describe("own SMS consent", () => {
  const a = { membershipId: memA, institutionId: schoolA, role: "GUARDIAN" };
  const guardianOf = async (m: mongoose.Types.ObjectId) =>
    (await Guardian.findOne({ institutionId: schoolA, membershipId: m }).lean()) as unknown as { _id: unknown; consent?: { sms?: boolean; source?: string } } | null;

  it("turns on with source APP, audits once, and is idempotent", async () => {
    expect(await getMySmsConsent(a)).toEqual({ hasPhone: true, sms: false });
    expect(await setMySmsConsent(a, true)).toEqual({ ok: true });
    expect(await setMySmsConsent(a, true)).toEqual({ ok: true });
    expect(await guardianOf(memA)).toMatchObject({ consent: { sms: true, source: "APP" } });
    expect(await AuditEvent.countDocuments({ institutionId: schoolA, action: "GUARDIAN_SMS_CONSENT_UPDATED", actorMembershipId: memA })).toBe(1);
    expect(await setMySmsConsent(a, false)).toEqual({ ok: true });
    expect((await guardianOf(memA))?.consent?.sms).toBe(false);
  });

  it("only touches the caller's own record, never across schools", async () => {
    expect((await guardianOf(memB))?.consent?.sms).toBeFalsy();
    expect(await setMySmsConsent({ ...a, institutionId: schoolB }, true)).toMatchObject({ ok: false });
    expect(await setMySmsConsent({ ...a, membershipId: oid() }, true)).toMatchObject({ ok: false });
  });

  it("needs a phone number to turn on", async () => {
    const m = oid();
    await Guardian.create({ institutionId: schoolA, fullName: "No Phone", membershipId: m, studentLinks: [{ studentId: kidA, relationship: "Aunt" }] });
    expect(await setMySmsConsent({ ...a, membershipId: m }, true)).toMatchObject({ ok: false });
  });

  it("staff cannot record consent as APP", async () => {
    const staff = { membershipId: oid(), institutionId: schoolA, role: "ADMIN" };
    const g = (await guardianOf(memA))!;
    expect(await setGuardianConsent({ studentId: String(kidA), guardianId: String(g._id), sms: true, source: "APP" }, staff)).toMatchObject({ ok: false });
  });
});

describe("shared-phone siblings", () => {
  it("one guardian record covers both children; strangers see neither", async () => {
    const sibs = await Student.create([
      { institutionId: schoolA, studentNumber: "S1", firstName: "Sib One" },
      { institutionId: schoolA, studentNumber: "S2", firstName: "Sib Two" },
    ]);
    const mem = oid();
    await Guardian.create({
      institutionId: schoolA, fullName: "Shared Parent", phone: "01700000099", membershipId: mem,
      studentLinks: sibs.map((s: { _id: unknown }) => ({ studentId: s._id, relationship: "Mother" })),
    });
    // The unique {institutionId, phone} index means a second record with this phone cannot exist.
    await expect(Guardian.create({ institutionId: schoolA, fullName: "Dup", phone: "01700000099" })).rejects.toThrow();
    const actorS = { membershipId: mem, institutionId: schoolA, role: "GUARDIAN" };
    const r = await listMyChildren(actorS);
    expect(r.children.map((c) => c.name).sort()).toEqual(["Sib One", "Sib Two"]);
    for (const s of sibs) expect(await getChildAttendance(actorS, String(s._id))).not.toBeNull();
    // Another guardian (memA) cannot read either sibling.
    for (const s of sibs) expect(await getChildInvoices({ membershipId: memA, institutionId: schoolA, role: "GUARDIAN" }, String(s._id))).toBeNull();
    // Their one consent toggle covers both children's alerts (single record).
    expect(await setMySmsConsent(actorS, true)).toEqual({ ok: true });
    expect(await Guardian.countDocuments({ institutionId: schoolA, phone: "01700000099", "consent.sms": true })).toBe(1);
  });
});
