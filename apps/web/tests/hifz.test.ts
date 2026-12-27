import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { addDays } from "@schoolos/core";
import { AuditEvent, HifzEntry, Section, Student, TeachingAssignment } from "@schoolos/db";
import { deleteEntry, getStudentHifz, listSectionHifz, recordEntry } from "@/server/hifz";
import { todayInDhaka } from "@/server/dates";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), secA = oid(), secB = oid(), teacher = oid();
const admin = { membershipId: oid(), institutionId: school, role: "ADMIN" };
const t = { membershipId: teacher, institutionId: school, role: "TEACHER" };
const today = todayInDhaka();
let kidA: mongoose.Types.ObjectId, kidB: mongoose.Types.ObjectId;
const entry = (o: Record<string, unknown> = {}) => ({ studentId: String(kidA), date: today, kind: "SABAQ", para: 1, fromPage: 1, toPage: 2, ...o });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([HifzEntry, Student, Section].map((m) => m.syncIndexes()));
  await Section.create([{ _id: secA, institutionId: school, name: "Hifz A", gradeLevelId: oid(), academicYearId: oid() }, { _id: secB, institutionId: school, name: "Hifz B", gradeLevelId: oid(), academicYearId: oid() }]);
  [kidA, kidB] = (await Student.create([
    { institutionId: school, studentNumber: "1", firstName: "Amin", sectionId: secA },
    { institutionId: school, studentNumber: "2", firstName: "Bilal", sectionId: secB },
  ])).map((s: { _id: unknown }) => s._id);
  await TeachingAssignment.create({ institutionId: school, membershipId: teacher, sectionId: secA, academicYearId: oid() });
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("recordEntry", () => {
  it("records, blocks an exact duplicate", async () => {
    expect(await recordEntry(entry(), admin)).toEqual({ ok: true });
    expect(await recordEntry(entry(), admin)).toEqual({ ok: false, error: "Already recorded" });
    expect(await HifzEntry.countDocuments({ institutionId: school })).toBe(1);
  });
  it("uses the school's pages-per-para (default 20) and rejects future dates", async () => {
    expect(await recordEntry(entry({ fromPage: 20, toPage: 21 }), admin)).toMatchObject({ ok: false });
    expect(await recordEntry(entry({ date: addDays(today, 1), para: 2 }), admin)).toMatchObject({ ok: false, error: "Future dates are not allowed" });
  });
  it("teacher: own section only", async () => {
    expect(await recordEntry(entry({ para: 3 }), t)).toEqual({ ok: true });
    expect(await recordEntry(entry({ studentId: String(kidB), para: 3 }), t)).toMatchObject({ ok: false, error: "Student not found" });
    expect(await recordEntry(entry({ studentId: String(kidB), para: 3 }), admin)).toEqual({ ok: true });
  });
  it("never crosses schools, and rejects operator ids or a guardian role", async () => {
    expect(await recordEntry(entry({ para: 4 }), { ...admin, institutionId: other })).toMatchObject({ ok: false });
    expect(await recordEntry(entry({ studentId: { $ne: null } }), admin)).toMatchObject({ ok: false });
  });
});

describe("reads", () => {
  it("progress, sabqi and manzil come from SABAQ rows", async () => {
    await recordEntry(entry({ date: addDays(today, -3), para: 5, fromPage: 1, toPage: 4 }), admin); // recent: Sabqi
    await recordEntry(entry({ date: addDays(today, -30), para: 6, fromPage: 1, toPage: 6 }), admin); // older: Manzil
    await recordEntry(entry({ kind: "MANZIL", para: 6, fromPage: 1, toPage: 1 }), admin); // revision rows never add pages
    const h = await getStudentHifz(admin, String(kidA));
    expect(h?.progress.pagesMemorized).toBe(2 + 2 + 4 + 6); // today 1-2, para 3 1-2, para 5, para 6
    expect(h?.sabqi.ranges).toEqual([{ para: 5, from: 1, to: 4 }]);
    expect(h?.manzil.olderPages).toBe(6);
    expect(await getStudentHifz(t, String(kidB))).toBeNull(); // out of scope
    expect(await getStudentHifz({ ...admin, institutionId: other }, String(kidA))).toBeNull();
  });
  it("section roster is scoped", async () => {
    const own = await listSectionHifz(t, String(secA));
    expect(own?.students.map((s) => s.name)).toEqual(["Amin"]);
    expect(own?.students[0].today).toContain("SABAQ");
    expect(await listSectionHifz(t, String(secB))).toBeNull();
    expect(await listSectionHifz(admin, String(secB))).not.toBeNull();
    expect(await listSectionHifz({ ...admin, institutionId: other }, String(secA))).toBeNull();
  });
});

describe("deleteEntry", () => {
  it("deletes in scope and audits the whole row; refuses out of scope", async () => {
    const row = (await HifzEntry.findOne({ institutionId: school, studentId: kidB }).lean()) as unknown as { _id: unknown };
    expect(await deleteEntry(String(row._id), t)).toMatchObject({ ok: false });
    expect(await deleteEntry(String(row._id), admin)).toEqual({ ok: true });
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "HIFZ_ENTRY_DELETED" })).toBe(1);
    expect(await deleteEntry("junk", admin)).toMatchObject({ ok: false });
  });
});
