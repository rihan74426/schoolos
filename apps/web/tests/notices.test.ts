import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AuditEvent, GradeLevel, Guardian, Institution, InstitutionPolicy, Notice, NotificationJob, Section, Student } from "@schoolos/db";
import { saveChannel } from "@/server/messaging";
import { listNotices, previewNotice, sendNotice } from "@/server/notices";
import { listMyNotices } from "@/server/guardian";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const as = (institutionId: mongoose.Types.ObjectId, role = "ADMIN", membershipId = oid()) => ({ membershipId, institutionId, role });
let schoolA: mongoose.Types.ObjectId;
let schoolB: mongoose.Types.ObjectId;
let grade5: string;
let secA: string;
let secB: string;
let sectionOfOtherSchool: string;
let n = 0;
const nonce = () => `nonce-${++n}-${randomBytes(4).toString("hex")}`;
const input = (over: Record<string, unknown> = {}) => ({ title: "Holiday", body: "School closed Sunday.", audience: { kind: "ALL" }, sendSms: false, nonce: nonce(), ...over });
const memConsent = oid(); // guardian login of the "consent" child (section A)
const memOther = oid(); // guardian login of the section B child

beforeAll(async () => {
  process.env.MESSAGING_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Notice, NotificationJob, Guardian, Student].map((m) => m.syncIndexes()));
  schoolA = (await Institution.create({ name: "Nur Madrasa", slug: "nur-n" }))._id;
  schoolB = (await Institution.create({ name: "Other School", slug: "other-n" }))._id;
  const year = await AcademicYear.create({ institutionId: schoolA, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
  const level = await GradeLevel.create({ institutionId: schoolA, name: "Class 5", order: 5 });
  const a = await Section.create({ institutionId: schoolA, academicYearId: year._id, gradeLevelId: level._id, name: "A" });
  const b = await Section.create({ institutionId: schoolA, academicYearId: year._id, gradeLevelId: level._id, name: "B" });
  const yearB = await AcademicYear.create({ institutionId: schoolB, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
  const levelB = await GradeLevel.create({ institutionId: schoolB, name: "Class 5", order: 5 });
  const other = await Section.create({ institutionId: schoolB, academicYearId: yearB._id, gradeLevelId: levelB._id, name: "A" });
  grade5 = String(level._id);
  secA = String(a._id);
  secB = String(b._id);
  sectionOfOtherSchool = String(other._id);
  const kids = await Student.create([
    { institutionId: schoolA, studentNumber: "1", firstName: "consent", sectionId: a._id },
    { institutionId: schoolA, studentNumber: "2", firstName: "noconsent", sectionId: a._id },
    { institutionId: schoolA, studentNumber: "3", firstName: "sibling", sectionId: a._id },
    { institutionId: schoolA, studentNumber: "4", firstName: "bsection", sectionId: b._id },
    { institutionId: schoolA, studentNumber: "5", firstName: "gone", sectionId: a._id, status: "WITHDRAWN" },
  ]);
  const id = (name: string) => kids.find((k: { firstName: string }) => k.firstName === name)!._id;
  await Guardian.create([
    { institutionId: schoolA, fullName: "P1", phone: "01711111111", consent: { sms: true }, membershipId: memConsent, studentLinks: [{ studentId: id("consent"), relationship: "Father" }, { studentId: id("sibling"), relationship: "Father" }] }, // shared phone: two kids, one record
    { institutionId: schoolA, fullName: "P2", phone: "01722222222", consent: { sms: false }, studentLinks: [{ studentId: id("noconsent"), relationship: "Mother" }] },
    { institutionId: schoolA, fullName: "P3", phone: "01733333333", consent: { sms: true }, membershipId: memOther, studentLinks: [{ studentId: id("bsection"), relationship: "Mother" }] },
    { institutionId: schoolA, fullName: "P4", phone: "01744444444", consent: { sms: true }, studentLinks: [{ studentId: id("gone"), relationship: "Mother" }] },
  ]);
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("notices", () => {
  it("only roles with notices:send; teachers and guardians are refused", async () => {
    for (const role of ["TEACHER", "GUARDIAN", "ACCOUNTS"]) {
      expect(await sendNotice(input(), as(schoolA, role))).toMatchObject({ ok: false });
      expect(await previewNotice(input(), as(schoolA, role))).toMatchObject({ ok: false });
    }
    expect(await listNotices(as(schoolA, "TEACHER"))).toEqual([]);
  });

  it("previews audience counts (active students only) and never reaches another school's section", async () => {
    const all = await previewNotice(input({ sendSms: true }), as(schoolA));
    expect(all).toMatchObject({ ok: true, students: 4, smsRecipients: 2, guardians: 3, cap: 500, channelReady: false });
    expect(await previewNotice(input({ audience: { kind: "SECTION", sectionId: secB } }), as(schoolA))).toMatchObject({ ok: true, students: 1, smsRecipients: 1 });
    expect(await previewNotice(input({ audience: { kind: "GRADE", gradeLevelId: grade5 } }), as(schoolA))).toMatchObject({ ok: true, students: 4 });
    expect(await previewNotice(input({ audience: { kind: "SECTION", sectionId: sectionOfOtherSchool } }), as(schoolA))).toMatchObject({ ok: false });
    expect(await previewNotice(input({ audience: { kind: "SECTION", sectionId: secA } }), as(schoolB))).toMatchObject({ ok: false });
  });

  it("in-app only: creates the notice and audit, queues no SMS", async () => {
    const res = await sendNotice(input(), as(schoolA));
    expect(res).toMatchObject({ ok: true, smsQueued: 0 });
    expect(await NotificationJob.countDocuments({ institutionId: schoolA, kind: "NOTICE" })).toBe(0);
    expect(await AuditEvent.countDocuments({ institutionId: schoolA, action: "NOTICE_SENT" })).toBe(1);
  });

  it("SMS without a channel is refused and writes nothing", async () => {
    const before = await Notice.countDocuments({ institutionId: schoolA });
    expect(await sendNotice(input({ sendSms: true }), as(schoolA))).toMatchObject({ ok: false });
    expect(await Notice.countDocuments({ institutionId: schoolA })).toBe(before);
  });

  it("SMS: one per opted-in phone (siblings share one), none for withdrawn students, and a double submit sends once", async () => {
    await saveChannel({ kind: "SMS", provider: "FAKE" }, as(schoolA));
    const same = nonce();
    const first = await sendNotice(input({ sendSms: true, nonce: same }), as(schoolA));
    expect(first).toMatchObject({ ok: true, smsQueued: 2 });
    const again = await sendNotice(input({ sendSms: true, nonce: same }), as(schoolA));
    expect(again).toMatchObject({ ok: true, duplicate: true, smsQueued: 2 });
    const jobs = (await NotificationJob.find({ institutionId: schoolA, kind: "NOTICE" }).lean()) as unknown as Array<{ to: string; text: string; status: string }>;
    expect(jobs.map((j) => j.to).sort()).toEqual(["+8801711111111", "+8801733333333"]);
    expect(jobs.every((j) => j.status === "QUEUED" && j.text.startsWith("Nur Madrasa: Holiday"))).toBe(true);
    expect(await Notice.countDocuments({ institutionId: schoolA, nonce: same })).toBe(1);
  });

  it("custom SMS wording is what parents get; unknown tokens and over-long text are refused and write nothing", async () => {
    await saveChannel({ kind: "SMS", provider: "FAKE" }, as(schoolA));
    const before = await Notice.countDocuments({ institutionId: schoolA });
    const jobsBefore = await NotificationJob.countDocuments({ institutionId: schoolA });
    const preview = await previewNotice(input({ sendSms: true, smsText: "{school}: URGENT {body}" }), as(schoolA));
    expect(preview).toMatchObject({ ok: true, smsPreview: "Nur Madrasa: URGENT School closed Sunday." });
    expect(await sendNotice(input({ sendSms: true, smsText: "Dear {guardian}, {body}" }), as(schoolA))).toMatchObject({ ok: false });
    const long = await sendNotice(input({ sendSms: true, body: "ক".repeat(400), smsText: "{body}" }), as(schoolA));
    expect(long).toMatchObject({ ok: false });
    expect((long as { error: string }).error).toContain("segments");
    expect(await Notice.countDocuments({ institutionId: schoolA })).toBe(before);
    expect(await NotificationJob.countDocuments({ institutionId: schoolA })).toBe(jobsBefore);

    const ok = await sendNotice(input({ sendSms: true, title: "Eid", smsText: "{school}: URGENT {body}" }), as(schoolA));
    expect(ok).toMatchObject({ ok: true, smsQueued: 2 });
    const texts = ((await NotificationJob.find({ institutionId: schoolA, kind: "NOTICE", text: /URGENT/ }).lean()) as unknown as Array<{ text: string }>).map((j) => j.text);
    expect(texts).toEqual(["Nur Madrasa: URGENT School closed Sunday.", "Nur Madrasa: URGENT School closed Sunday."]);
    const notice = (await Notice.findOne({ institutionId: schoolA, title: "Eid" }).lean()) as unknown as { smsTemplate?: string };
    expect(notice.smsTemplate).toBe("{school}: URGENT {body}");
  });

  it("refuses a send above the school's recipient cap", async () => {
    await InstitutionPolicy.create({ institutionId: schoolA, policy: { messaging: { maxRecipientsPerNotice: 1 } } });
    const before = await Notice.countDocuments({ institutionId: schoolA });
    const res = await sendNotice(input({ sendSms: true }), as(schoolA));
    expect(res).toMatchObject({ ok: false });
    expect((res as { error: string }).error).toContain("limit is 1");
    expect(await Notice.countDocuments({ institutionId: schoolA })).toBe(before);
    expect(await sendNotice(input({ sendSms: true, audience: { kind: "SECTION", sectionId: secB } }), as(schoolA))).toMatchObject({ ok: true, smsQueued: 1 });
  });

  it("guardians see only notices for their children's group", async () => {
    await sendNotice(input({ title: "Section A only", audience: { kind: "SECTION", sectionId: secA } }), as(schoolA));
    const mineA = (await listMyNotices({ ...as(schoolA, "GUARDIAN"), membershipId: memConsent })).map((x) => x.title);
    const mineB = (await listMyNotices({ ...as(schoolA, "GUARDIAN"), membershipId: memOther })).map((x) => x.title);
    expect(mineA).toContain("Section A only");
    expect(mineB).not.toContain("Section A only");
    expect(mineB).toContain("Holiday"); // "everyone" notices reach both
    expect(await listMyNotices({ ...as(schoolB, "GUARDIAN"), membershipId: memConsent })).toEqual([]); // wrong school
    expect(await listMyNotices({ ...as(schoolA, "GUARDIAN"), membershipId: oid() })).toEqual([]); // no guardian record
  });

  it("staff list shows readable audience names, scoped to the school", async () => {
    const rows = await listNotices(as(schoolA));
    expect(rows.find((r) => r.title === "Section A only")?.audience).toBe("Section A");
    expect(await listNotices(as(schoolB))).toEqual([]);
  });
});
