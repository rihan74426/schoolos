import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, ClassSubject, GradeLevel, Membership, Subject } from "@schoolos/db";
import { getSetupProgress } from "@/server/setup";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const a = oid(), b = oid();

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("getSetupProgress", () => {
  it("counts only this school's saved data", async () => {
    await AcademicYear.create({ institutionId: a, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
    const g = await GradeLevel.create({ institutionId: a, name: "Class 1" });
    const s = await Subject.create({ institutionId: a, code: "ENG", name: "English" });
    await ClassSubject.create({ institutionId: a, gradeLevelId: g._id, subjectId: s._id, defaultMaxMarks: 100 });
    const pa = await getSetupProgress(a);
    expect(pa.steps.find((x: { key: string }) => x.key === "academic-year")?.done).toBe(true);
    expect(pa.steps.find((x: { key: string }) => x.key === "subjects")?.done).toBe(true);
    const pb = await getSetupProgress(b);
    expect(pb.completed).toBe(0);
    expect(pb.next?.key).toBe("academic-year");
  });
  it("the founder alone is not a team; an invited teacher is", async () => {
    await Membership.create({ institutionId: a, clerkUserId: "u_owner", role: "OWNER", active: true });
    expect((await getSetupProgress(a)).steps.find((x: { key: string }) => x.key === "team")?.done).toBe(false);
    await Membership.create({ institutionId: a, clerkUserId: "u_t", role: "TEACHER", active: true });
    expect((await getSetupProgress(a)).steps.find((x: { key: string }) => x.key === "team")?.done).toBe(true);
    await Membership.create({ institutionId: b, clerkUserId: "u_g", role: "GUARDIAN", active: true });
    expect((await getSetupProgress(b)).steps.find((x: { key: string }) => x.key === "team")?.done).toBe(false);
  });
});
