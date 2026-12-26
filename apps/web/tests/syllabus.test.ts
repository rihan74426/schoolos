import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AuditEvent, Book, ClassSubject, GradeLevel, Subject, Syllabus } from "@schoolos/db";
import { createBook, getSyllabusPlan, listBooks, saveSyllabus } from "@/server/syllabus";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const admin = { membershipId: oid(), institutionId: school, role: "ADMIN" };
let grade: mongoose.Types.ObjectId, math: mongoose.Types.ObjectId, art: mongoose.Types.ObjectId;
const input = (o: Record<string, unknown> = {}) => ({
  gradeLevelId: String(grade), subjectId: String(math), startsOn: "2026-01-04", endsOn: "2026-06-27", periodsPerWeek: 5,
  chapters: [{ title: "Algebra", periods: 40 }, { title: "Geometry", periods: 30 }], ...o,
});

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Syllabus, Book, Subject, GradeLevel, ClassSubject, AcademicYear].map((m) => m.syncIndexes()));
  grade = (await GradeLevel.create({ institutionId: school, name: "Class 6" }))._id;
  [math, art] = (await Subject.create([{ institutionId: school, code: "MTH", name: "Math" }, { institutionId: school, code: "ART", name: "Art" }])).map((s: { _id: unknown }) => s._id);
  await ClassSubject.create({ institutionId: school, gradeLevelId: grade, subjectId: math, defaultMaxMarks: 100 });
  await AcademicYear.create({ institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("saveSyllabus", () => {
  it("saves, replaces in place, audits before/after, and plans", async () => {
    expect(await saveSyllabus(input({ totalMarks: 70 }), admin)).toEqual({ ok: true });
    expect(await saveSyllabus(input({ totalMarks: 70, chapters: [{ title: "Algebra", periods: 10 }] }), admin)).toEqual({ ok: true });
    expect(await Syllabus.countDocuments({ institutionId: school })).toBe(1);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "SYLLABUS_SAVED" })).toBe(2);
    const p = await getSyllabusPlan(school, String(grade), String(math));
    expect(p?.plan).toMatchObject({ weeks: 25, capacity: 125, needed: 10, fits: true });
    expect(p?.plan.chapters[0]).toMatchObject({ startWeek: 1, endWeek: 2, marks: 70 });
  });
  it("flags a plan that does not fit instead of rejecting it", async () => {
    expect(await saveSyllabus(input({ chapters: [{ title: "Big", periods: 60 }], periodsPerWeek: 1, startsOn: "2026-01-04", endsOn: "2026-02-14" }), admin)).toEqual({ ok: true });
    expect((await getSyllabusPlan(school, String(grade), String(math)))?.plan).toMatchObject({ fits: false, shortfallPeriods: 54 });
  });
  it("rejects dates outside the academic year", async () => {
    expect(await saveSyllabus(input({ startsOn: "2025-12-01" }), admin)).toMatchObject({ ok: false });
    expect(await saveSyllabus(input({ endsOn: "2027-01-10" }), admin)).toMatchObject({ ok: false });
  });
  it("needs the subject mapped to the class, and a real class", async () => {
    expect(await saveSyllabus(input({ subjectId: String(art) }), admin)).toMatchObject({ ok: false, error: "That subject is not set up for this class" });
    expect(await saveSyllabus(input({ gradeLevelId: String(oid()) }), admin)).toMatchObject({ ok: false });
  });
  it("never crosses schools, and rejects operator ids", async () => {
    expect(await saveSyllabus(input(), { ...admin, institutionId: other })).toMatchObject({ ok: false });
    expect(await getSyllabusPlan(other, String(grade), String(math))).toBeNull();
    expect(await saveSyllabus(input({ subjectId: { $ne: null } }), admin)).toMatchObject({ ok: false });
    expect(await getSyllabusPlan(school, "junk", String(math))).toBeNull();
  });
  it("needs a current academic year", async () => {
    const s2 = oid();
    expect(await saveSyllabus(input(), { ...admin, institutionId: s2 })).toMatchObject({ ok: false });
  });
});

describe("review fixes", () => {
  it("custom marks and non-teaching weeks round-trip into the plan", async () => {
    const chapters = [{ title: "Algebra", periods: 10, marks: 40 }, { title: "Geometry", periods: 10, marks: 30 }];
    expect(await saveSyllabus(input({ totalMarks: 70, nonTeachingWeeks: 5, chapters }), admin)).toEqual({ ok: true });
    const p = await getSyllabusPlan(school, String(grade), String(math));
    expect(p?.plan).toMatchObject({ calendarWeeks: 25, weeks: 20, nonTeachingWeeks: 5 });
    expect(p?.plan.chapters.map((c: { marks?: number }) => c.marks)).toEqual([40, 30]);
    expect(await saveSyllabus(input({ totalMarks: 70, chapters: [{ title: "A", periods: 1, marks: 10 }] }), admin)).toMatchObject({ ok: false });
  });
  it("audits a book as Book and a syllabus as Syllabus", async () => {
    await createBook({ gradeLevelId: String(grade), subjectId: String(math), title: "Audit Book" }, admin);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "BOOK_ADDED", entityType: "Book" })).toBe(1);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "SYLLABUS_SAVED", entityType: { $ne: "Syllabus" } })).toBe(0);
  });
});

describe("books", () => {
  it("adds once per class and subject, scoped to the school", async () => {
    expect(await createBook({ gradeLevelId: String(grade), subjectId: String(math), title: "Math 6" }, admin)).toEqual({ ok: true });
    expect(await createBook({ gradeLevelId: String(grade), subjectId: String(math), title: "Math 6" }, admin)).toMatchObject({ ok: false });
    expect((await listBooks(school, String(grade), String(math))).filter((b) => b.title === "Math 6")).toHaveLength(1); // other tests also add books here
    expect(await listBooks(other, String(grade), String(math))).toHaveLength(0);
  });
  it("syllabus book must belong to the same class and subject", async () => {
    const foreign = await Book.create({ institutionId: school, gradeLevelId: oid(), subjectId: math, title: "Other class" });
    expect(await saveSyllabus(input({ bookId: String(foreign._id) }), admin)).toMatchObject({ ok: false });
  });
});
