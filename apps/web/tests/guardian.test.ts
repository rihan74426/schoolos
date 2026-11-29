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
