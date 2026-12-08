import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, GradeLevel, Invoice, Payment, Section, Student } from "@schoolos/db";
import { exportCollectionCsv } from "@/server/fee-report";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const mk = (role: string, institutionId = school) => ({ membershipId: oid(), institutionId, role });
const accounts = mk("ACCOUNTS"), teacher = mk("TEACHER"), foreign = mk("ACCOUNTS", other);
const level = oid(), sec = oid(), stu = oid(), inv = oid();

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Payment, Invoice, Student, Section, GradeLevel, AuditEvent].map((m) => m.syncIndexes()));
  await GradeLevel.collection.insertOne({ _id: level, institutionId: school, name: "Five" });
  await Section.collection.insertOne({ _id: sec, institutionId: school, gradeLevelId: level, name: "A" });
  await Student.collection.insertOne({ _id: stu, institutionId: school, studentNumber: "1", firstName: "=evil", sectionId: sec, status: "ACTIVE" });
  await Invoice.collection.insertOne({ _id: inv, institutionId: school, invoiceNumber: "INV-1", period: "2026-12" });
  const p = (n: string, paidOn: string, amountMinor: number, method: string, kind = "PAYMENT") => ({ institutionId: school, invoiceId: inv, studentId: stu, kind, amountMinor, method, paidOn, receiptNumber: n, reference: "", ...(kind === "REVERSAL" ? { reason: "wrong amount" } : {}) });
  await Payment.collection.insertMany([
    p("R1", "2026-12-02", 100000, "CASH"), p("R2", "2026-12-03", 50000, "BKASH"), p("R3", "2026-12-04", -100000, "CASH", "REVERSAL"), p("R0", "2026-11-01", 999900, "CASH"),
    { ...p("F1", "2026-12-02", 777700, "CASH"), institutionId: other },
  ]);
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

const range = { from: "2026-12-01", to: "2026-12-31" };
describe("collection report", () => {
  it("denies roles without fees:read", async () => {
    await expect(exportCollectionCsv(teacher, range)).rejects.toMatchObject({ status: 403 });
  });
  it("nets payments and reversals, in range and in school only", async () => {
    const r = await exportCollectionCsv(accounts, range);
    expect(r).toMatchObject({ ok: true, rows: 3, netMinor: 50000 });
    if (r.ok) {
      expect(r.csv).toContain("Net total");
      expect(r.csv).toContain("'=evil");
      expect(r.csv).not.toContain("R0");
      expect(r.csv).not.toContain("F1");
    }
  });
  it("filters by method; unknown method is ignored", async () => {
    expect(await exportCollectionCsv(accounts, { ...range, method: "BKASH" })).toMatchObject({ ok: true, rows: 1, netMinor: 50000 });
    expect(await exportCollectionCsv(accounts, { ...range, method: "x" })).toMatchObject({ ok: true, rows: 3 });
  });
  it("other school, bad dates, cap, audit", async () => {
    expect(await exportCollectionCsv(foreign, range)).toMatchObject({ ok: true, rows: 1 });
    expect(await exportCollectionCsv(accounts, { from: "2026-02-31", to: "2026-03-01" })).toMatchObject({ ok: false });
    expect(await exportCollectionCsv(accounts, { from: "2025-01-01", to: "2026-12-31" })).toMatchObject({ ok: false });
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "COLLECTION_EXPORTED" })).toBeGreaterThan(0);
  });
});
