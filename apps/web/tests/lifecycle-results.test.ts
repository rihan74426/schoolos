import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { buildInitialPolicy } from "@schoolos/core";
import { AcademicYear, Assessment, Exam, GradeLevel, InstitutionPolicy, Membership, ResultSnapshot, Section, Student, TeachingAssignment } from "@schoolos/db";
import { createStudent, setStudentStatus } from "@/server/students";
import { createSubject, mapSubjectToClass } from "@/server/subjects";
import { approveSheet, createExam, openExam, saveMarks, submitSheet } from "@/server/exams";
import { decideCorrection, getReportCard, getResults, publishExam, requestCorrection } from "@/server/results";
import { applyPromotion, getPromotionSheet } from "@/server/promotion";

// Results in the chain: marks -> approval -> publish -> correction -> promotion, with the same students throughout.
let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const as = (role: string, institutionId = school, membershipId: unknown = oid()) => ({ institutionId, membershipId, role });
const principal = as("PRINCIPAL"), coordinator = as("ACADEMIC_COORDINATOR"), teacher = as("TEACHER");
const id: Record<string, string> = {};
let exam = "", paper = "";

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await InstitutionPolicy.create({ institutionId: school, policy: buildInitialPolicy("bd-school"), version: 1 }); // gpa-5, pass 33%
  await Membership.create({ _id: teacher.membershipId, institutionId: school, clerkUserId: "user_teacher", role: "TEACHER" });
  const y26 = await AcademicYear.create({ institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
  const y27 = await AcademicYear.create({ institutionId: school, name: "2027", startsOn: "2027-01-01", endsOn: "2027-12-31" });
  const l6 = await GradeLevel.create({ institutionId: school, name: "Class 6", sortOrder: 6 });
  const l7 = await GradeLevel.create({ institutionId: school, name: "Class 7", sortOrder: 7 });
  const sec = await Section.create({ institutionId: school, academicYearId: y26._id, gradeLevelId: l6._id, name: "A" });
  const stay = await Section.create({ institutionId: school, academicYearId: y27._id, gradeLevelId: l6._id, name: "A" });
  const up = await Section.create({ institutionId: school, academicYearId: y27._id, gradeLevelId: l7._id, name: "A" });
  Object.assign(id, { y26: String(y26._id), y27: String(y27._id), l6: String(l6._id), sec: String(sec._id), stay: String(stay._id), up: String(up._id) });
  for (const n of ["1", "2", "3"]) {
    const r = await createStudent({ studentNumber: n, firstName: `S${n}` }, id.sec, principal);
    if (!r.ok) throw new Error(r.error);
    id[`s${n}`] = r.id;
  }
  const subject = await createSubject({ code: "MATH", name: "Mathematics", isCore: true }, principal);
  if (!subject.ok) throw new Error(subject.error);
  id.math = subject.id;
  await mapSubjectToClass({ gradeLevelId: id.l6, subjectId: id.math, defaultMaxMarks: 100 }, principal);
  await TeachingAssignment.create({ institutionId: school, membershipId: teacher.membershipId, sectionId: id.sec, subjectId: id.math, academicYearId: id.y26 });
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

const P = (studentId: string, marks: number) => ({ studentId, status: "PRESENT", marks });
const suggestions = async () => {
  const r = await getPromotionSheet(principal, id.y26, id.y27, id.sec);
  if (!r.ok) throw new Error(r.error);
  return Object.fromEntries(r.sheet.students.map((s) => [s.name, s.suggestion]));
};

describe("results through promotion", () => {
  it("marks are entered, approved by someone else, and published for exactly the exam's candidates", async () => {
    const made = await createExam({ name: "Annual", academicYearId: id.y26, gradeLevelId: id.l6 }, principal);
    if (!made.ok) throw new Error(made.error);
    exam = made.id;
    expect(await openExam(exam, principal)).toEqual({ ok: true });
    paper = String(((await Assessment.findOne({ institutionId: school, examId: exam }).lean()) as unknown as { _id: unknown })._id);
    expect(await saveMarks({ assessmentId: paper, entries: [P(id.s1, 90), P(id.s2, 20), P(id.s3, 60)] }, coordinator)).toMatchObject({ ok: true });
    expect(await submitSheet(paper, coordinator)).toEqual({ ok: true });
    expect(await approveSheet(paper, coordinator)).toMatchObject({ ok: false }); // not your own sheet
    expect(await approveSheet(paper, principal)).toEqual({ ok: true });
    expect(await publishExam(exam, principal)).toEqual({ ok: true, version: 1, students: 3 });
    const r = await getResults(principal, exam);
    expect(r?.results.map((x) => [x.studentNumber, x.passed]).sort()).toEqual([["1", true], ["2", false], ["3", true]]);
  });

  it("promotion suggestions follow the published result", async () => {
    expect(await suggestions()).toEqual({ S1: "PROMOTE", S2: "RETAIN", S3: "PROMOTE" });
  });

  it("an approved correction publishes version 2 and the suggestion follows it; version 1 stays", async () => {
    const asked = await requestCorrection({ assessmentId: paper, studentId: id.s2, status: "PRESENT", marks: 75, reason: "Totalling mistake found on the script" }, teacher);
    if (!asked.ok) throw new Error(asked.error);
    expect(await decideCorrection({ correctionId: asked.id, approve: true }, principal)).toMatchObject({ ok: true, version: 2 });
    expect(await ResultSnapshot.countDocuments({ institutionId: school, examId: exam })).toBe(2);
    const v1 = (await ResultSnapshot.findOne({ institutionId: school, examId: exam, version: 1 }).lean()) as unknown as { results: Array<{ studentNumber: string; passed: boolean }> };
    expect(v1.results.find((x) => x.studentNumber === "2")?.passed).toBe(false);
    expect(await suggestions()).toEqual({ S1: "PROMOTE", S2: "PROMOTE", S3: "PROMOTE" });
  });

  it("a student who leaves after publishing keeps their published result and drops out of the promotion sheet", async () => {
    expect(await setStudentStatus({ studentId: id.s3, status: "WITHDRAWN" }, principal)).toMatchObject({ ok: true });
    expect((await getResults(principal, exam))?.results).toHaveLength(3);
    expect(await getReportCard(principal, exam, id.s3)).toMatchObject({ result: { studentNumber: "3" } });
    expect(await suggestions()).toEqual({ S1: "PROMOTE", S2: "PROMOTE" });
  });

  it("promotion moves the students on and the published results stay readable", async () => {
    const res = await applyPromotion(principal, { fromYearId: id.y26, toYearId: id.y27, sectionId: id.sec, promoteSectionId: id.up, retainSectionId: id.stay, decisions: [{ studentId: id.s1, decision: "PROMOTE" }, { studentId: id.s2, decision: "PROMOTE" }] });
    expect(res).toEqual({ ok: true, moved: 2 });
    const at = async (n: string) => (await Student.findOne({ institutionId: school, studentNumber: n }).lean()) as unknown as { sectionId?: unknown; status: string };
    expect(String((await at("1")).sectionId)).toBe(id.up);
    expect(String((await at("2")).sectionId)).toBe(id.up);
    expect((await at("3")).status).toBe("WITHDRAWN");
    expect(await getReportCard(principal, exam, id.s1)).toMatchObject({ version: 2, result: { studentNumber: "1", passed: true } });
    expect(await Exam.findOne({ _id: exam, institutionId: school }).lean()).toMatchObject({ status: "PUBLISHED", resultVersion: 2 });
  });

  it("another school sees no results and cannot publish or promote", async () => {
    const stranger = as("PRINCIPAL", other);
    expect(await getResults(stranger, exam)).toBeNull();
    expect(await getReportCard(stranger, exam, id.s1)).toBeNull();
    expect(await publishExam(exam, stranger)).toMatchObject({ ok: false });
    expect((await getPromotionSheet(stranger, id.y26, id.y27, id.sec)).ok).toBe(false);
  });
});
