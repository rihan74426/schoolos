import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { buildInitialPolicy } from "@schoolos/core";
import { InstitutionPolicy, Invoice, SchoolHoliday } from "@schoolos/db";
import { todayInDhaka } from "@/server/dates";
import { collectionSummary, listInvoices, overdueInvoiceCount } from "@/server/invoices";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const A = oid(), B = oid();
const as = (institutionId = A) => ({ membershipId: oid(), institutionId, role: "ACCOUNTS" }) as never;
const today = todayInDhaka();
const back = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const inv = (institutionId: mongoose.Types.ObjectId, number: string, dueDate: string) => ({
  institutionId, invoiceNumber: number, studentId: oid(), planId: oid(), period: today.slice(0, 7), lines: [{ title: "Tuition", amountMinor: 100000 }],
  subtotalMinor: 100000, discountMinor: 0, lateRemitMinor: 0, paidMinor: 0, status: "OPEN", dueDate, adjustments: [],
});

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const fees = { currency: "BDT", lateFee: { mode: "FLAT", flatMinor: 10000, graceDays: 0 }, scholarshipCapPercent: 50 };
  const calendar = { termsPerYear: 3, weekendDays: [] };
  for (const id of [A, B]) await InstitutionPolicy.create({ institutionId: id, policy: buildInitialPolicy("bd-school", { fees, calendar }), version: 1 });
  // School A is closed for the last four days including today; school B has no holiday.
  await SchoolHoliday.create({ institutionId: A, title: "Break", from: back(3), to: today });
  await Invoice.collection.insertMany([
    inv(A, "A-CLOSED", back(3)), // due on a closed day: due date moves past today, no late fee
    inv(A, "A-LATE", back(5)),   // due on an open day: only one open day since (today-4), so one late day
    inv(B, "B-SAME", back(3)),   // same dates in a school without the holiday: overdue with a fee
  ]);
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("fees and closed days", () => {
  it("a due date inside a closed run is not overdue and carries no late fee", async () => {
    const list = await listInvoices(as(), { status: "OVERDUE" });
    expect(list.rows.map((r) => r.number)).toEqual(["A-LATE"]);
    expect(list.rows[0].balanceMinor).toBe(110000);
    const all = await listInvoices(as(), {});
    const closed = all.rows.find((r) => r.number === "A-CLOSED")!;
    expect(closed.overdue).toBe(false);
    expect(closed.balanceMinor).toBe(100000);
  });

  it("dashboard counts and totals agree with the list", async () => {
    expect(await overdueInvoiceCount(as())).toBe(1);
    const s = await collectionSummary(as());
    expect(s.overdueCount).toBe(1);
    expect(s.outstandingMinor).toBe(100000 + 110000);
  });

  it("another school is not affected by this school's holiday", async () => {
    const list = await listInvoices(as(B), { status: "OVERDUE" });
    expect(list.rows.map((r) => r.number)).toEqual(["B-SAME"]);
    expect(list.rows[0].balanceMinor).toBe(110000);
  });
});
