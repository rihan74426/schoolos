import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Invoice, Payment, Staff, Student } from "@schoolos/db";
import { getCashBook } from "@/server/cash-book";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), stu = oid(), inv = oid();
const as = (role: string, institutionId = school) => ({ institutionId, membershipId: oid(), role }) as never;
const pay = (o: Record<string, unknown>) => ({ institutionId: school, invoiceId: inv, studentId: stu, kind: "PAYMENT", method: "CASH", paidOn: "2027-01-05", ...o });

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([Payment, Invoice, Student, Staff].map((m) => m.collection.deleteMany({})));
  await Student.collection.insertOne({ _id: stu, institutionId: school, studentNumber: "S-1", firstName: "Test", lastName: "Child" });
  await Invoice.collection.insertOne({ _id: inv, institutionId: school, invoiceNumber: "INV-1", period: "2027-01" });
  await Payment.collection.insertMany([
    pay({ receiptNumber: "R1", amountMinor: 50000 }),
    pay({ receiptNumber: "R2", amountMinor: -10000, kind: "REVERSAL", reason: "wrong amount entered" }),
    pay({ receiptNumber: "R3", amountMinor: 30000, method: "BKASH", reference: "TX1" }),
    pay({ receiptNumber: "R4", amountMinor: 99900, paidOn: "2027-01-06" }),
    pay({ institutionId: other, receiptNumber: "R1", amountMinor: 77700 }),
  ]);
});

describe("cash book by receiver", () => {
  it("totals each receiver, names them from the staff profile and keeps schools apart", async () => {
    const m1 = oid(), m2 = oid();
    await Staff.collection.insertMany([
      { institutionId: school, membershipId: m1, fullName: "Rahim Uddin", phone: "+8801700000001" },
      { institutionId: other, membershipId: m2, fullName: "Other School Person", phone: "+8801700000002" },
    ]);
    await Payment.collection.updateOne({ institutionId: school, receiptNumber: "R1" }, { $set: { receivedByMembershipId: m1 } });
    await Payment.collection.updateOne({ institutionId: school, receiptNumber: "R2" }, { $set: { receivedByMembershipId: m2 } });
    const b = (await getCashBook(as("ACCOUNTS"), "2027-01-05"))!;
    expect(b.receivers).toEqual([
      { name: "Rahim Uddin", count: 1, cashMinor: 50000, netMinor: 50000 },
      { name: "", count: 2, cashMinor: -10000, netMinor: 20000 },
    ]);
    expect(JSON.stringify(b.receivers)).not.toContain("Other School Person");
  });
});

describe("daily cash book", () => {
  it("groups by method with net, cash and reversals", async () => {
    const b = (await getCashBook(as("ACCOUNTS"), "2027-01-05"))!;
    expect(b.netMinor).toBe(70000);
    expect(b.cashMinor).toBe(40000);
    expect(b.groups.map((g) => g.method)).toEqual(["CASH", "BKASH"]);
    expect(b.groups[0].lines.map((l) => l.receipt)).toEqual(["R1", "R2"]);
    expect(b.groups[0].lines[0].student).toContain("S-1");
  });
  it("shows only the chosen day and only this school", async () => {
    expect((await getCashBook(as("ACCOUNTS"), "2027-01-06"))!.netMinor).toBe(99900);
    expect((await getCashBook(as("ACCOUNTS", other), "2027-01-06"))!.groups).toEqual([]);
    expect((await getCashBook(as("ACCOUNTS", other), "2027-01-05"))!.netMinor).toBe(77700);
  });
  it("denies roles without fees:read and ignores a bad date", async () => {
    expect(await getCashBook(as("GUARDIAN"), "2027-01-05")).toBeNull();
    const b = (await getCashBook(as("ADMIN"), "2027-02-30"))!;
    expect(b.date).not.toBe("2027-02-30");
  });
});
