import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Application } from "@schoolos/db";
import { admissionsTile } from "@/server/dashboard";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const A = oid(), B = oid();
const as = (institutionId: mongoose.Types.ObjectId, role: string) => ({ membershipId: oid(), institutionId, role });
const row = (institutionId: mongoose.Types.ObjectId, status: string, n: number) => ({ institutionId, academicYearId: oid(), gradeLevelId: oid(), firstName: `Kid${n}`, nameKey: `kid${n}`, status, guardian: { name: "G", phone: `0171000000${n}` } });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Application.collection.insertMany([row(A, "APPLIED", 1), row(A, "APPLIED", 2), row(A, "SHORTLISTED", 3), row(A, "ENROLLED", 4), row(B, "APPLIED", 5)] as never);
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("new applications tile", () => {
  it("counts only APPLIED applications of this school and asks for attention", async () => {
    expect(await admissionsTile(as(A, "ADMIN"))).toMatchObject({ key: "applications", value: "2", tone: "warn", href: "/admin/admissions?status=APPLIED" });
    expect(await admissionsTile(as(B, "ADMIN"))).toMatchObject({ value: "1" });
  });
  it("is calm at zero and hidden from roles that cannot open admissions", async () => {
    expect(await admissionsTile(as(oid(), "ADMIN"))).toMatchObject({ value: "0", tone: "ok" });
    for (const role of ["TEACHER", "GUARDIAN", "STUDENT"]) expect(await admissionsTile(as(A, role))).toBeNull();
  });
});
