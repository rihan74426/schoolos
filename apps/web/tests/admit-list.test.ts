import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Assessment, AuditEvent, Exam, GradeLevel, Institution } from "@schoolos/db";
import { admitCardsFromList } from "@/server/admit-list";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const as = (role: string, institutionId = school) => ({ institutionId, membershipId: oid(), role });
const principal = as("PRINCIPAL"), teacher = as("TEACHER"), foreign = as("PRINCIPAL", other);
let exam = oid();
const csv = (t: string, name = "list.csv") => ({ name, bytes: Buffer.from(t) });

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([Exam, Assessment, GradeLevel, Institution, AuditEvent].map((m) => m.collection.deleteMany({})));
  const level = oid();
  exam = oid();
  await GradeLevel.collection.insertOne({ _id: level, institutionId: school, name: "Six" });
  await Institution.collection.insertOne({ _id: school, name: "Madrasa", slug: "m" });
  await Exam.collection.insertOne({ _id: exam, institutionId: school, name: "Annual", status: "ENTRY", gradeLevelId: level });
});

describe("admit cards from a list", () => {
  it("previews rows without a PDF and without audit", async () => {
    const r = await admitCardsFromList(principal, String(exam), csv("Name,Roll\nAli,1\nZaid,2"), true);
    expect(r).toMatchObject({ ok: true, rows: [{ name: "Ali", roll: "1" }, { name: "Zaid", roll: "2" }] });
    expect(await AuditEvent.countDocuments({ institutionId: school })).toBe(0);
  });
  it("makes a PDF and audits the count only, never the names", async () => {
    const r = await admitCardsFromList(principal, String(exam), csv("Name\nAli\nZaid"), false);
    expect(r.ok && r.pdf?.subarray(0, 5).toString()).toBe("%PDF-");
    const ev = (await AuditEvent.findOne({ institutionId: school, action: "ADMIT_CARDS_FROM_LIST" }).lean()) as unknown as { metadata: Record<string, unknown> };
    expect(ev.metadata).toEqual({ students: 2 });
    expect(JSON.stringify(ev)).not.toContain("Ali");
  });
  it("denies teachers, other schools and bad exam ids", async () => {
    expect((await admitCardsFromList(teacher, String(exam), csv("Name\nAli"), true)).ok).toBe(false);
    expect((await admitCardsFromList(foreign, String(exam), csv("Name\nAli"), true)).ok).toBe(false);
    expect((await admitCardsFromList(principal, "nope", csv("Name\nAli"), true)).ok).toBe(false);
    expect((await admitCardsFromList(principal, String(oid()), csv("Name\nAli"), true)).ok).toBe(false);
  });
  it("refuses unsupported, empty, oversized and nameless files", async () => {
    expect((await admitCardsFromList(principal, String(exam), csv("x", "list.xls"), true)).ok).toBe(false);
    expect((await admitCardsFromList(principal, String(exam), { name: "a.csv", bytes: Buffer.alloc(0) }, true)).ok).toBe(false);
    expect((await admitCardsFromList(principal, String(exam), { name: "a.csv", bytes: Buffer.alloc(1_000_001, 65) }, true)).ok).toBe(false);
    expect((await admitCardsFromList(principal, String(exam), csv("a,b\nc,d"), true)).ok).toBe(false);
    expect((await admitCardsFromList(principal, String(exam), { name: "a.xlsx", bytes: Buffer.from("not a zip") }, true)).ok).toBe(false);
  });
});
