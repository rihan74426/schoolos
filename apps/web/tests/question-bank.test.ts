import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, GradeLevel, Institution, InstitutionPolicy, Paper, Question, Section, Subject, TeachingAssignment } from "@schoolos/db";
import { approvePaper, createPaper, savePaper, submitPaper } from "@/server/papers";
import { archiveQuestion, listBank, saveToBank } from "@/server/question-bank";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const mk = (role: string, institutionId = school) => ({ membershipId: oid(), institutionId, role });
const admin = mk("ADMIN"), teacher = mk("TEACHER"), stranger = mk("TEACHER"), foreign = mk("ADMIN", other);
let level: mongoose.Types.ObjectId, subject: mongoose.Types.ObjectId;

const body = {
  lang: "en", layout: "WRITTEN", header: { schoolName: "S", examName: "E", className: "Five", subjectName: "Fiqh" }, durationMinutes: 60, fullMarks: 4, showPartMarks: false,
  sections: [{ title: "Short", kind: "SHORT", marksEach: 2, items: [{ text: "a" }, { text: "b" }] }],
};

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Paper, Question, AuditEvent, GradeLevel, Subject, Section, TeachingAssignment, Institution, InstitutionPolicy].map((m) => m.syncIndexes()));
  level = oid(); subject = oid();
  const sec = oid();
  await GradeLevel.collection.insertOne({ _id: level, institutionId: school, name: "Five", sortOrder: 1 });
  await Subject.collection.insertOne({ _id: subject, institutionId: school, name: "Fiqh" });
  await Section.collection.insertOne({ _id: sec, institutionId: school, gradeLevelId: level, name: "A", status: "ACTIVE" });
  await TeachingAssignment.collection.insertOne({ institutionId: school, membershipId: teacher.membershipId, sectionId: sec, subjectId: subject, status: "ACTIVE" });
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

const paper = async (approve: boolean) => {
  const r = await createPaper(teacher, { gradeLevelId: String(level), subjectId: String(subject), lang: "en", layout: "WRITTEN", examName: "E", durationMinutes: 60, fullMarks: 4 });
  if (!r.ok) throw new Error(r.error);
  await savePaper(teacher, r.id, 1, body);
  if (approve) { await submitPaper(teacher, r.id); await approvePaper(admin, r.id); }
  return r.id;
};

describe("question bank", () => {
  it("only an approved paper can be banked", async () => {
    expect(await saveToBank(teacher, await paper(false))).toMatchObject({ ok: false });
  });
  it("banking is idempotent and audited; second paper adds nothing", async () => {
    expect(await saveToBank(teacher, await paper(true))).toMatchObject({ ok: true, added: 2, existing: 0 });
    expect(await saveToBank(teacher, await paper(true))).toMatchObject({ ok: true, added: 0, existing: 2 });
    expect(await Question.countDocuments({ institutionId: school })).toBe(2);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "QUESTION_BANKED" })).toBe(2);
  });
  it("concurrent banking does not duplicate", async () => {
    const id = await paper(true);
    await Promise.all([saveToBank(teacher, id), saveToBank(admin, id)]);
    expect(await Question.countDocuments({ institutionId: school })).toBe(2);
  });
  it("list: writers only, school scoped, bad ids empty", async () => {
    const q = { gradeLevelId: String(level), subjectId: String(subject) };
    expect((await listBank(teacher, q)).length).toBe(2);
    expect(await listBank(stranger, q)).toEqual([]);
    expect(await listBank(foreign, q)).toEqual([]);
    expect(await listBank(admin, { gradeLevelId: "x", subjectId: "y" })).toEqual([]);
    expect(await listBank(admin, { ...q, search: "zzz" })).toEqual([]);
  });
  it("archive needs approver role and school match", async () => {
    const [first] = await listBank(admin, { gradeLevelId: String(level), subjectId: String(subject) });
    expect(await archiveQuestion(teacher, first.id)).toMatchObject({ ok: false });
    expect(await archiveQuestion(foreign, first.id)).toMatchObject({ ok: false });
    expect(await archiveQuestion(admin, first.id)).toMatchObject({ ok: true });
    expect(await archiveQuestion(admin, first.id)).toMatchObject({ ok: false });
    expect((await listBank(admin, { gradeLevelId: String(level), subjectId: String(subject) })).length).toBe(1);
  });
});
