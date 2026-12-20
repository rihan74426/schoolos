import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AuditEvent, Enrollment, Exam, GradeLevel, ResultSnapshot, Section, Student } from "@schoolos/db";
import { undoPromotion, listUndoablePromotions } from "@/server/promotion-undo";
import { AttendanceSession } from "@schoolos/db";
import { applyPromotion, getPromotionSheet, promotionOverview } from "@/server/promotion";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const as = (role: string, institutionId = school) => ({ institutionId, membershipId: oid(), role });
const principal = as("PRINCIPAL"), teacher = as("TEACHER"), foreign = as("PRINCIPAL", other);
const y1 = oid(), y2 = oid(), g5 = oid(), g6 = oid();
const s5a = oid(), s6a = oid(), s5a2 = oid(), s6b = oid(); // 5A/6A in year 1 is not used for 6; 2027 sections below
let kids: Record<string, mongoose.Types.ObjectId> = {};
const plan = (over: Record<string, unknown> = {}) => ({
  fromYearId: String(y1), toYearId: String(y2), sectionId: String(s5a), promoteSectionId: String(s6a), retainSectionId: String(s5a2),
  decisions: [{ studentId: String(kids.pass), decision: "PROMOTE" }, { studentId: String(kids.fail), decision: "RETAIN" }, { studentId: String(kids.left), decision: "WITHDRAW" }], ...over,
});

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await Enrollment.syncIndexes(); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([AcademicYear, GradeLevel, Section, Student, Enrollment, Exam, ResultSnapshot, AuditEvent].map((m) => m.collection.deleteMany({})));
  await AcademicYear.collection.insertMany([{ _id: y1, institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true }, { _id: y2, institutionId: school, name: "2027", startsOn: "2027-01-01", endsOn: "2027-12-31" }]);
  await GradeLevel.collection.insertMany([{ _id: g5, institutionId: school, name: "Five", sortOrder: 5 }, { _id: g6, institutionId: school, name: "Six", sortOrder: 6 }]);
  await Section.collection.insertMany([
    { _id: s5a, institutionId: school, academicYearId: y1, gradeLevelId: g5, name: "A", status: "ACTIVE" },
    { _id: s5a2, institutionId: school, academicYearId: y2, gradeLevelId: g5, name: "A", status: "ACTIVE" },
    { _id: s6a, institutionId: school, academicYearId: y2, gradeLevelId: g6, name: "A", status: "ACTIVE" },
    { _id: s6b, institutionId: school, academicYearId: y1, gradeLevelId: g6, name: "A", status: "ACTIVE" },
  ]);
  kids = { pass: oid(), fail: oid(), left: oid() };
  for (const [k, id] of Object.entries(kids)) {
    await Student.collection.insertOne({ _id: id, institutionId: school, studentNumber: k, firstName: k, status: "ACTIVE", sectionId: s5a });
    await Enrollment.collection.insertOne({ institutionId: school, studentId: id, sectionId: s5a, academicYearId: y1, startsOn: "2026-01-01", status: "ACTIVE" });
  }
  const exam = oid();
  await Exam.collection.insertOne({ _id: exam, institutionId: school, name: "Final", status: "PUBLISHED", academicYearId: y1, gradeLevelId: g5, publishedAt: new Date() });
  await ResultSnapshot.collection.insertOne({ institutionId: school, examId: exam, version: 1, scheme: {}, results: [{ studentId: String(kids.pass), passed: true }, { studentId: String(kids.fail), passed: false }] });
});

describe("year-end promotion", () => {
  it("suggests from the published result; no result means no suggestion", async () => {
    const r = await getPromotionSheet(principal, String(y1), String(y2), String(s5a));
    expect(r.ok && Object.fromEntries(r.sheet.students.map((s) => [s.name, s.suggestion]))).toEqual({ pass: "PROMOTE", fail: "RETAIN", left: null });
    expect(r.ok && r.sheet.promoteTargets.map((t) => t.id)).toEqual([String(s6a)]);
  });
  it("applies the plan: enrollments closed, new ones opened, student sections and statuses set, one audit", async () => {
    expect(await applyPromotion(principal, plan())).toEqual({ ok: true, moved: 3 });
    const st = async (id: unknown) => (await Student.findOne({ _id: id, institutionId: school }).lean()) as unknown as { status: string; sectionId: unknown };
    expect(String((await st(kids.pass)).sectionId)).toBe(String(s6a));
    expect(String((await st(kids.fail)).sectionId)).toBe(String(s5a2));
    expect((await st(kids.left)).status).toBe("WITHDRAWN");
    expect(await Enrollment.countDocuments({ institutionId: school, academicYearId: y2 })).toBe(2);
    expect(await Enrollment.countDocuments({ institutionId: school, academicYearId: y1, status: "COMPLETED" })).toBe(2);
    expect(await Enrollment.countDocuments({ institutionId: school, academicYearId: y1, status: "WITHDRAWN" })).toBe(1);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "PROMOTION_APPLIED" })).toBe(1);
  });
  it("a second apply or two racing applies move nobody twice", async () => {
    const r = await Promise.all([applyPromotion(principal, plan()), applyPromotion(principal, plan())]);
    expect(r.filter((x) => x.ok).length).toBe(1);
    expect((await applyPromotion(principal, plan())).ok).toBe(false);
    expect(await Enrollment.countDocuments({ institutionId: school, academicYearId: y2 })).toBe(2);
  });
  it("refuses an incomplete plan, wrong targets, early graduation, and wrong years", async () => {
    expect((await applyPromotion(principal, plan({ decisions: [{ studentId: String(kids.pass), decision: "PROMOTE" }] }))).ok).toBe(false);
    expect((await applyPromotion(principal, plan({ promoteSectionId: String(s5a2) }))).ok).toBe(false); // same class, not next
    expect((await applyPromotion(principal, plan({ retainSectionId: String(s6a) }))).ok).toBe(false);
    expect((await applyPromotion(principal, plan({ decisions: [{ studentId: String(kids.pass), decision: "GRADUATE" }, { studentId: String(kids.fail), decision: "RETAIN" }, { studentId: String(kids.left), decision: "WITHDRAW" }] }))).ok).toBe(false);
    expect((await applyPromotion(principal, plan({ fromYearId: String(y2), toYearId: String(y1) }))).ok).toBe(false);
    expect(await Enrollment.countDocuments({ institutionId: school, academicYearId: y2 })).toBe(0);
  });
  it("last class graduates to alumni", async () => {
    const stu = oid();
    await Student.collection.insertOne({ _id: stu, institutionId: school, studentNumber: "g", firstName: "g", status: "ACTIVE", sectionId: s6b });
    await Enrollment.collection.insertOne({ institutionId: school, studentId: stu, sectionId: s6b, academicYearId: y1, startsOn: "2026-01-01", status: "ACTIVE" });
    const r = await applyPromotion(principal, { fromYearId: String(y1), toYearId: String(y2), sectionId: String(s6b), decisions: [{ studentId: String(stu), decision: "GRADUATE" }] });
    expect(r.ok).toBe(true);
    expect(((await Student.findOne({ _id: stu, institutionId: school }).lean()) as unknown as { status: string }).status).toBe("ALUMNI");
  });
  it("denies teachers; other schools see nothing and move nothing", async () => {
    expect((await applyPromotion(teacher, plan())).ok).toBe(false);
    expect((await applyPromotion(foreign, plan())).ok).toBe(false);
    expect((await getPromotionSheet(foreign, String(y1), String(y2), String(s5a))).ok).toBe(false);
    expect((await getPromotionSheet(principal, "x", String(y2), String(s5a))).ok).toBe(false);
    expect((await promotionOverview(teacher, String(y1))).sections).toEqual([]);
    expect((await promotionOverview(foreign, String(y1))).sections).toEqual([]);
    expect((await promotionOverview(principal, String(y1))).sections.find((s) => s.id === String(s5a))?.waiting).toBe(3);
  });
});

describe("undo promotion", () => {
  const applied = async () => { await applyPromotion(principal, plan()); return (await listUndoablePromotions(principal))[0].id; };
  const why = { reason: "Applied to the wrong section" };

  it("puts students, enrollments and statuses back, once", async () => {
    const id = await applied();
    expect(await undoPromotion(principal, { auditId: id, ...why })).toEqual({ ok: true, restored: 3 });
    expect(await Enrollment.countDocuments({ institutionId: school, academicYearId: y2 })).toBe(0);
    expect(await Enrollment.countDocuments({ institutionId: school, academicYearId: y1, status: "ACTIVE" })).toBe(3);
    const stu = (await Student.find({ institutionId: school }).lean()) as unknown as Array<{ status: string; sectionId: unknown }>;
    expect(stu.every((x) => x.status === "ACTIVE" && String(x.sectionId) === String(s5a))).toBe(true);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "PROMOTION_UNDONE" })).toBe(1);
    expect(await listUndoablePromotions(principal)).toEqual([]);
    expect(await undoPromotion(principal, { auditId: id, ...why })).toEqual({ ok: false, error: "This promotion was already undone." });
  });
  it("can be applied again after an undo", async () => {
    await undoPromotion(principal, { auditId: await applied(), ...why });
    expect((await applyPromotion(principal, plan())).ok).toBe(true);
  });
  it("is refused when attendance was taken in the new section", async () => {
    const id = await applied();
    await AttendanceSession.collection.insertOne({ institutionId: school, sectionId: s6a, date: "2027-01-05", status: "ACTIVE", entries: [{ studentId: kids.pass, status: "PRESENT" }] });
    const r = await undoPromotion(principal, { auditId: id, ...why });
    expect(r.ok).toBe(false);
    expect(await Enrollment.countDocuments({ institutionId: school, academicYearId: y2 })).toBe(2);
  });
  it("is refused when a student moved again", async () => {
    const id = await applied();
    await Enrollment.collection.updateOne({ institutionId: school, studentId: kids.pass, academicYearId: y2 }, { $set: { status: "WITHDRAWN" } });
    expect((await undoPromotion(principal, { auditId: id, ...why })).ok).toBe(false);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "PROMOTION_UNDONE" })).toBe(0);
  });
  it("needs a reason, the permission, and stays inside the school", async () => {
    const id = await applied();
    expect((await undoPromotion(principal, { auditId: id, reason: "oops" })).ok).toBe(false);
    expect((await undoPromotion(teacher, { auditId: id, ...why })).ok).toBe(false);
    expect(await undoPromotion(foreign, { auditId: id, ...why })).toEqual({ ok: false, error: "Promotion not found" });
    expect(await listUndoablePromotions(foreign)).toEqual([]);
    expect(await Enrollment.countDocuments({ institutionId: school, academicYearId: y2 })).toBe(2);
  });
});
