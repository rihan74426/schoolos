import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { buildInitialPolicy } from "@schoolos/core";
import { AuditEvent, GradingScheme, Guardian, Institution, InstitutionPolicy, Invoice, NotificationJob, Student } from "@schoolos/db";
import { saveChannel } from "@/server/messaging";
import { updateMessagingPolicy } from "@/server/policy";
import { enqueueAllFeeReminders, enqueueFeeReminders } from "@/server/fee-reminders";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const as = (institutionId: mongoose.Types.ObjectId, role = "ADMIN") => ({ membershipId: oid(), institutionId, role });
const TODAY = "2026-12-10";
let schoolA: mongoose.Types.ObjectId;
let schoolB: mongoose.Types.ObjectId;
let n = 0;
const kid: Record<string, mongoose.Types.ObjectId> = {};

const invoice = (institutionId: mongoose.Types.ObjectId, studentId: mongoose.Types.ObjectId, dueDate: string, over: Record<string, unknown> = {}) =>
  Invoice.create({ institutionId, invoiceNumber: `INV-${++n}`, studentId, planId: oid(), period: "2026-12", lines: [{ title: "Tuition", amountMinor: 150000 }], subtotalMinor: 150000, dueDate, ...over });

beforeAll(async () => {
  process.env.MESSAGING_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Invoice, NotificationJob, Guardian, Student, InstitutionPolicy].map((m) => m.syncIndexes()));
  schoolA = (await Institution.create({ name: "Nur Madrasa", slug: "nur-fr" }))._id;
  schoolB = (await Institution.create({ name: "Other School", slug: "other-fr" }))._id;
  for (const id of [schoolA, schoolB]) {
    const policy = buildInitialPolicy("bd-school", { calendar: { termsPerYear: 3, weekendDays: [] } }); // weekly closed days would make late days depend on the weekday the test runs
    // updateInstitutionPolicy requires the policy's grading scheme to exist and be ACTIVE.
    await GradingScheme.create({ institutionId: id, key: policy.gradingSchemeKey, name: "GPA", status: "ACTIVE", passPercent: 33, bands: [{ label: "A", minPercent: 0, gradePoint: 5 }] });
    await InstitutionPolicy.create({ institutionId: id, policy });
  }
  const kids = await Student.create([
    { institutionId: schoolA, studentNumber: "1", firstName: "Consent" },
    { institutionId: schoolA, studentNumber: "2", firstName: "Sibling" },
    { institutionId: schoolA, studentNumber: "3", firstName: "NoConsent" },
    { institutionId: schoolA, studentNumber: "4", firstName: "Gone", status: "WITHDRAWN" },
    { institutionId: schoolB, studentNumber: "1", firstName: "Foreign" },
  ]);
  for (const k of kids) kid[k.firstName] = k._id;
  await Guardian.create([
    { institutionId: schoolA, fullName: "P1", phone: "01711111111", consent: { sms: true }, studentLinks: [{ studentId: kid.Consent, relationship: "Father" }, { studentId: kid.Sibling, relationship: "Father" }] },
    { institutionId: schoolA, fullName: "P2", phone: "01722222222", consent: { sms: false }, studentLinks: [{ studentId: kid.NoConsent, relationship: "Mother" }] },
    { institutionId: schoolA, fullName: "P3", phone: "01733333333", consent: { sms: true }, studentLinks: [{ studentId: kid.Gone, relationship: "Mother" }] },
    { institutionId: schoolB, fullName: "P4", phone: "01744444444", consent: { sms: true }, studentLinks: [{ studentId: kid.Foreign, relationship: "Mother" }] },
  ]);
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

const jobs = (institutionId = schoolA) => NotificationJob.find({ institutionId, kind: "FEE_REMINDER" }).lean() as unknown as Promise<Array<{ to: string; text: string; status: string }>>;

describe("fee reminders", () => {
  it("do nothing while the school has not switched them on", async () => {
    await saveChannel({ kind: "SMS", provider: "FAKE" }, as(schoolA));
    await saveChannel({ kind: "SMS", provider: "FAKE" }, as(schoolB));
    await invoice(schoolA, kid.Consent, "2026-12-12");
    expect(await enqueueFeeReminders(schoolA, TODAY)).toMatchObject({ queued: 0 });
  });

  it("settings validate, are versioned and audited", async () => {
    const on = { maxRecipientsPerNotice: 500, feeReminder: { enabled: true, daysBefore: 3 } };
    expect(await updateMessagingPolicy({ ...on, feeReminder: { enabled: true, daysBefore: 99 } }, 1, as(schoolA))).toMatchObject({ ok: false });
    expect(await updateMessagingPolicy(on, 7, as(schoolA))).toMatchObject({ ok: false }); // stale version
    expect(await updateMessagingPolicy(on, 1, as(schoolA))).toMatchObject({ ok: true, version: 2 });
    expect(await AuditEvent.countDocuments({ institutionId: schoolA, action: { $regex: /POLICY/ } })).toBeGreaterThanOrEqual(1);
  });

  it("queues once per invoice and opted-in phone, only for unpaid invoices due inside the window", async () => {
    await invoice(schoolA, kid.Sibling, "2026-12-13"); // inside window, same phone as Consent's guardian: separate child, separate SMS
    await invoice(schoolA, kid.Consent, "2026-12-20", { period: "2026-11" }); // beyond window
    await invoice(schoolA, kid.Consent, "2026-12-05", { period: "2026-10" }); // already overdue: reminders are before the due date
    await invoice(schoolA, kid.Consent, "2026-12-11", { period: "2026-09", status: "PAID" });
    await invoice(schoolA, kid.Consent, "2026-12-11", { period: "2026-08", paidMinor: 150000 }); // settled balance
    await invoice(schoolA, kid.NoConsent, "2026-12-12"); // guardian did not opt in
    await invoice(schoolA, kid.Gone, "2026-12-12"); // withdrawn student
    expect(await enqueueFeeReminders(schoolA, TODAY)).toMatchObject({ queued: 2 });
    const rows = await jobs();
    expect(rows.map((r) => r.to)).toEqual(["+8801711111111", "+8801711111111"]);
    expect(rows.every((r) => r.status === "QUEUED" && r.text.includes("BDT 1,500.00") && r.text.includes("Nur Madrasa"))).toBe(true);
    expect(rows.some((r) => r.text.includes("Consent") && r.text.includes("2026-12-12"))).toBe(true);
    expect(rows.some((r) => r.text.includes("Sibling") && r.text.includes("2026-12-13"))).toBe(true);
    expect(await AuditEvent.countDocuments({ institutionId: schoolA, action: "FEE_REMINDERS_QUEUED" })).toBe(1);
  });

  it("a rerun, or a later day whose window overlaps, sends nothing new", async () => {
    expect(await enqueueFeeReminders(schoolA, TODAY)).toMatchObject({ queued: 0 });
    expect(await enqueueFeeReminders(schoolA, "2026-12-11")).toMatchObject({ queued: 0 });
    expect(await NotificationJob.countDocuments({ institutionId: schoolA, kind: "FEE_REMINDER" })).toBe(2);
  });

  it("a partial payment shows only the balance", async () => {
    await invoice(schoolA, kid.Consent, "2026-12-13", { period: "2026-07", paidMinor: 50000 });
    expect(await enqueueFeeReminders(schoolA, TODAY)).toMatchObject({ queued: 1 });
    expect((await jobs()).filter((r) => r.text.includes("BDT 1,000.00"))).toHaveLength(1);
  });

  it("is per school: another school's switch, channel and data stay separate", async () => {
    await invoice(schoolB, kid.Foreign, "2026-12-12");
    expect(await enqueueFeeReminders(schoolB, TODAY)).toMatchObject({ queued: 0 }); // school B never enabled it
    expect(await jobs(schoolB)).toEqual([]);
    expect(await enqueueAllFeeReminders(TODAY)).toMatchObject({ schools: 2, queued: 0, failed: 0 });
  });

  it("needs an active SMS channel", async () => {
    await mongoose.connection.collection("messagingchannels").updateMany({ institutionId: schoolA }, { $set: { active: false } });
    await invoice(schoolA, kid.Consent, "2026-12-12", { period: "2026-06" }); // would queue if the channel were active
    expect(await enqueueFeeReminders(schoolA, TODAY)).toMatchObject({ queued: 0 });
  });
});

describe("fee reminders on a busy day", () => {
  it("queue every due invoice, not just the first page", async () => {
    await saveChannel({ kind: "SMS", provider: "FAKE" }, as(schoolA));
    const before = await NotificationJob.countDocuments({ institutionId: schoolA, kind: "FEE_REMINDER" });
    const docs = Array.from({ length: 1100 }, () => ({ institutionId: schoolA, invoiceNumber: `INV-${++n}`, studentId: kid.Consent, planId: oid(), period: "2026-12", lines: [{ title: "Tuition", amountMinor: 150000 }], subtotalMinor: 150000, dueDate: "2026-12-12", status: "OPEN", paidMinor: 0 }));
    await Invoice.insertMany(docs);
    const r = await enqueueFeeReminders(schoolA, TODAY);
    expect(r.queued).toBeGreaterThanOrEqual(1100);
    expect(await NotificationJob.countDocuments({ institutionId: schoolA, kind: "FEE_REMINDER" })).toBeGreaterThanOrEqual(before + 1100);
    expect(await enqueueFeeReminders(schoolA, TODAY)).toMatchObject({ queued: 0, complete: true }); // rerun adds nothing
  });
  it("report an incomplete run when the deadline has passed instead of stopping silently", async () => {
    const r = await enqueueFeeReminders(schoolA, TODAY, Date.now() - 1);
    expect(r).toMatchObject({ queued: 0, complete: false });
  });
});
