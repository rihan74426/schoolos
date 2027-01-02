import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, CashClose, CashDayGuard, Payment } from "@schoolos/db";
import { getCashBook } from "@/server/cash-book";
import { closeCashDay, enterCashDay, ensureCashDayGuard, isCashDayClosed, reopenCashDay } from "@/server/cash-close";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), stu = oid(), inv = oid();
const as = (role: string, institutionId = school) => ({ institutionId, membershipId: oid(), role }) as never;
const pay = (o: Record<string, unknown>) => ({ institutionId: school, invoiceId: inv, studentId: stu, kind: "PAYMENT", method: "CASH", paidOn: "2026-01-05", ...o });

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await Promise.all([CashClose, CashDayGuard].map((m) => m.syncIndexes())); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([Payment, CashClose, CashDayGuard, AuditEvent].map((m) => m.collection.deleteMany({})));
  await Payment.collection.insertMany([pay({ receiptNumber: "R1", amountMinor: 50000 }), pay({ receiptNumber: "R2", amountMinor: 30000, method: "BKASH" })]);
});

describe("cash day close", () => {
  it("stores server-computed totals and audits", async () => {
    expect(await closeCashDay(as("ACCOUNTS"), "2026-01-05")).toEqual({ ok: true });
    const row = await CashClose.findOne({ institutionId: school, date: "2026-01-05" }).lean();
    expect(row).toMatchObject({ netMinor: 80000, cashMinor: 50000, paymentCount: 2 });
    expect(await isCashDayClosed(school, "2026-01-05")).toBe(true);
    expect(await isCashDayClosed(school, "2026-01-06")).toBe(false);
    expect(await isCashDayClosed(other, "2026-01-05")).toBe(false);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "CASH_DAY_CLOSED" })).toBe(1);
  });

  it("denies other roles, bad and future dates", async () => {
    expect((await closeCashDay(as("TEACHER"), "2026-01-05")).ok).toBe(false);
    expect((await closeCashDay(as("ACCOUNTS"), "2027-02-30")).ok).toBe(false);
    expect((await closeCashDay(as("ACCOUNTS"), { $ne: null })).ok).toBe(false);
    expect((await closeCashDay(as("ACCOUNTS"), "2999-01-01")).ok).toBe(false);
    expect(await CashClose.countDocuments({ institutionId: school })).toBe(0);
  });

  it("closes a day once even when two people click at the same time", async () => {
    const rs = await Promise.all(Array.from({ length: 4 }, () => closeCashDay(as("ACCOUNTS"), "2026-01-05")));
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(await CashClose.countDocuments({ institutionId: school })).toBe(1);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "CASH_DAY_CLOSED" })).toBe(1);
  });

  it("flags a closed day whose figures later changed", async () => {
    await closeCashDay(as("ACCOUNTS"), "2026-01-05");
    expect((await getCashBook(as("ACCOUNTS"), "2026-01-05"))!.closed).toMatchObject({ changed: false });
    await Payment.collection.insertOne(pay({ receiptNumber: "R9", amountMinor: 100 }));
    expect((await getCashBook(as("ACCOUNTS"), "2026-01-05"))!.closed).toMatchObject({ changed: true });
  });

  it("reopens only for leaders with a reason, only in this school", async () => {
    await closeCashDay(as("ACCOUNTS"), "2026-01-05");
    expect((await reopenCashDay(as("ACCOUNTS"), { date: "2026-01-05", reason: "recount needed today" })).ok).toBe(false);
    expect((await reopenCashDay(as("ADMIN"), { date: "2026-01-05", reason: "short" })).ok).toBe(false);
    expect((await reopenCashDay(as("ADMIN", other), { date: "2026-01-05", reason: "recount needed today" })).ok).toBe(false);
    expect(await isCashDayClosed(school, "2026-01-05")).toBe(true);
    expect(await reopenCashDay(as("ADMIN"), { date: "2026-01-05", reason: "recount needed today" })).toEqual({ ok: true });
    expect(await isCashDayClosed(school, "2026-01-05")).toBe(false);
    expect((await reopenCashDay(as("ADMIN"), { date: "2026-01-05", reason: "recount needed today" })).ok).toBe(false);
    const a = await AuditEvent.findOne({ institutionId: school, action: "CASH_DAY_REOPENED" }).lean();
    expect(JSON.stringify(a?.metadata)).toContain("recount needed today");
  });

  it("a closed day takes no more writes, a reopened day takes them again", async () => {
    await ensureCashDayGuard(school, "2026-01-05");
    expect(await enterCashDay(school, "2026-01-05", {})).toBe(true);
    expect((await closeCashDay(as("ACCOUNTS"), "2026-01-05")).ok).toBe(true);
    expect(await enterCashDay(school, "2026-01-05", {})).toBe(false);
    expect(await enterCashDay(other, "2026-01-05", {})).toBe(false); // other school has no row for the day: nothing to count, nothing leaks
    await reopenCashDay(as("ADMIN"), { date: "2026-01-05", reason: "recount needed today" });
    expect(await enterCashDay(school, "2026-01-05", {})).toBe(true);
  });

  it("a payment counted after a close read the counter makes the close fail, never a silent drift", async () => {
    await ensureCashDayGuard(school, "2026-01-05");
    const seen = ((await CashDayGuard.findOne({ institutionId: school, date: "2026-01-05" }).lean()) as unknown as { writes: number }).writes; // what closeCashDay reads first
    expect(await enterCashDay(school, "2026-01-05", {})).toBe(true); // a payment lands after that read
    const claim = await CashDayGuard.updateOne({ institutionId: school, date: "2026-01-05", closed: { $ne: true }, writes: seen }, { $set: { closed: true } });
    expect(claim.modifiedCount).toBe(0); // the close would be refused
    expect(await enterCashDay(school, "2026-01-05", {})).toBe(true); // and the day stays open for writes
  });

  it("concurrent payments and a close end in a consistent state: closed means no more writes get in", async () => {
    for (let round = 0; round < 6; round++) {
      await Promise.all([CashClose, CashDayGuard].map((m) => m.collection.deleteMany({})));
      await ensureCashDayGuard(school, "2026-01-05");
      await Promise.all([closeCashDay(as("ACCOUNTS"), "2026-01-05"), ...[1, 2, 3].map(() => enterCashDay(school, "2026-01-05", {}))]);
      const closedRow = await CashClose.exists({ institutionId: school, date: "2026-01-05" });
      const guard = (await CashDayGuard.findOne({ institutionId: school, date: "2026-01-05" }).lean()) as unknown as { closed: boolean };
      expect(Boolean(closedRow)).toBe(guard.closed); // the two records never disagree
      if (closedRow) expect(await enterCashDay(school, "2026-01-05", {})).toBe(false);
    }
  });
});
