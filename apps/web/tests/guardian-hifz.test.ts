import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Guardian, HifzEntry, Student } from "@schoolos/db";
import { getChildHifz } from "@/server/guardian";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), memA = oid(), memB = oid(), teacher = oid();
let kidA: mongoose.Types.ObjectId, kidB: mongoose.Types.ObjectId;
const a = { membershipId: memA, institutionId: school, role: "GUARDIAN" };

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([HifzEntry, Guardian, Student].map((m) => m.syncIndexes()));
  [kidA, kidB] = (await Student.create([
    { institutionId: school, studentNumber: "1", firstName: "Amin" },
    { institutionId: school, studentNumber: "2", firstName: "Bilal" },
  ])).map((s: { _id: unknown }) => s._id);
  await Guardian.create([
    { institutionId: school, fullName: "A", phone: "01700000001", membershipId: memA, studentLinks: [{ studentId: kidA, relationship: "Father" }] },
    { institutionId: school, fullName: "B", phone: "01700000002", membershipId: memB, studentLinks: [{ studentId: kidB, relationship: "Father" }] },
  ]);
  const row = (studentId: mongoose.Types.ObjectId, o: Record<string, unknown>) => ({ institutionId: school, studentId, kind: "SABAQ", date: "2026-12-01", para: 1, fromPage: 1, toPage: 3, recordedByMembershipId: teacher, ...o });
  await HifzEntry.create([
    row(kidA, { mistakes: 2, rating: "GOOD", note: "internal: weak on madd" }),
    row(kidA, { kind: "MANZIL", para: 1, fromPage: 1, toPage: 1, date: "2026-12-02" }),
    row(kidB, { para: 2, fromPage: 1, toPage: 5, note: "other child" }),
  ]);
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("getChildHifz", () => {
  it("shows progress and recent rows for the own child, never teacher notes", async () => {
    const r = await getChildHifz(a, String(kidA));
    expect(r).toMatchObject({ pagesMemorized: 3, parasCompleted: 0, last: { para: 1, page: 3 } });
    expect(r?.recent).toHaveLength(2);
    expect(JSON.stringify(r)).not.toContain("internal");
    expect(JSON.stringify(r)).not.toContain("note");
  });
  it("refuses another guardian's child, other schools and bad ids", async () => {
    expect(await getChildHifz(a, String(kidB))).toBeNull();
    expect(await getChildHifz({ ...a, institutionId: other }, String(kidA))).toBeNull();
    expect(await getChildHifz(a, "junk")).toBeNull();
    expect(await getChildHifz({ ...a, membershipId: oid() }, String(kidA))).toBeNull();
  });
});
