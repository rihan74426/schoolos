import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { buildInitialPolicy } from "@schoolos/core";
import { GradingScheme, Guardian, Institution, InstitutionPolicy, Invoice, NotificationJob, SchoolHoliday, Student } from "@schoolos/db";
import { saveChannel } from "@/server/messaging";
import { updateMessagingPolicy } from "@/server/policy";
import { enqueueFeeReminders } from "@/server/fee-reminders";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const as = (institutionId: mongoose.Types.ObjectId) => ({ membershipId: oid(), institutionId, role: "ADMIN" });
let school: mongoose.Types.ObjectId;
let kid: mongoose.Types.ObjectId;
let n = 0;
const invoice = (dueDate: string) =>
  Invoice.create({ institutionId: school, invoiceNumber: `INV-${++n}`, studentId: kid, planId: oid(), period: `2026-0${n}`, lines: [{ title: "Tuition", amountMinor: 150000 }], subtotalMinor: 150000, dueDate });
const jobs = () => NotificationJob.find({ institutionId: school, kind: "FEE_REMINDER" }).lean() as unknown as Promise<Array<{ text: string }>>;

beforeAll(async () => {
  process.env.MESSAGING_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Invoice, NotificationJob, Guardian, Student, InstitutionPolicy].map((m) => m.syncIndexes()));
  school = (await Institution.create({ name: "Nur Madrasa", slug: "nur-frc" }))._id;
  const policy = buildInitialPolicy("bd-school", { calendar: { termsPerYear: 3, weekendDays: [] } });
  await GradingScheme.create({ institutionId: school, key: policy.gradingSchemeKey, name: "GPA", status: "ACTIVE", passPercent: 33, bands: [{ label: "A", minPercent: 0, gradePoint: 5 }] });
  await InstitutionPolicy.create({ institutionId: school, policy });
  await saveChannel({ kind: "SMS", provider: "FAKE" }, as(school));
  await updateMessagingPolicy({ maxRecipientsPerNotice: 500, feeReminder: { enabled: true, daysBefore: 3 } }, 1, as(school));
  kid = (await Student.create({ institutionId: school, studentNumber: "1", firstName: "Child" }))._id;
  await Guardian.create({ institutionId: school, fullName: "P1", phone: "01711111111", consent: { sms: true }, studentLinks: [{ studentId: kid, relationship: "Father" }] });
  // Closed 2026-12-10 to 2026-12-12.
  await SchoolHoliday.create({ institutionId: school, title: "Break", from: "2026-12-10", to: "2026-12-12" });
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("fee reminders and closed days", () => {
  it("remind by the effective due date and say that date", async () => {
    await invoice("2026-12-11"); // written date is inside the closed run: really due 2026-12-13
    expect(await enqueueFeeReminders(school, "2026-12-09")).toMatchObject({ queued: 0 }); // 13th is four days away, outside a 3-day window
    expect(await enqueueFeeReminders(school, "2026-12-10")).toMatchObject({ queued: 1 });
    const rows = await jobs();
    expect(rows).toHaveLength(1);
    expect(rows[0].text).toContain("2026-12-13");
    expect(rows[0].text).not.toContain("2026-12-11");
  });

  it("an invoice whose written date passed during the closed run is still reminded once", async () => {
    await invoice("2026-12-09"); // open day, really due 2026-12-09: already past on the 10th, no reminder
    expect(await enqueueFeeReminders(school, "2026-12-10")).toMatchObject({ queued: 0 });
    await invoice("2026-12-10"); // written date today, really due the 13th
    expect(await enqueueFeeReminders(school, "2026-12-11")).toMatchObject({ queued: 1 });
    expect(await enqueueFeeReminders(school, "2026-12-12")).toMatchObject({ queued: 0 });
  });
});
