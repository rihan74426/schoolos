import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, SchoolHoliday } from "@schoolos/db";
import { addHoliday, getCalendarPage, getDayStatus, listHolidayRanges, removeHoliday } from "@/server/holidays";

type A = Parameters<typeof addHoliday>[0];
let mongod: MongoMemoryServer;
const A_ID = new mongoose.Types.ObjectId();
const B_ID = new mongoose.Types.ObjectId();
const actor = (role: string, institutionId = A_ID) => ({ role, institutionId, membershipId: new mongoose.Types.ObjectId() }) as unknown as A;

beforeAll(async () => { mongod = await MongoMemoryServer.create(); await mongoose.connect(mongod.getUri()); await SchoolHoliday.syncIndexes(); });
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });
beforeEach(async () => { await SchoolHoliday.collection.deleteMany({}); await AuditEvent.collection.deleteMany({}); });

describe("school holidays", () => {
  it("adds a holiday and audits it", async () => {
    expect(await addHoliday(actor("ADMIN"), { title: "Eid", from: "2027-03-10", to: "2027-03-14" })).toEqual({ ok: true });
    expect(await listHolidayRanges(A_ID)).toEqual([{ from: "2027-03-10", to: "2027-03-14" }]);
    expect(await AuditEvent.countDocuments({ institutionId: A_ID, action: "HOLIDAY_ADDED" })).toBe(1);
  });

  it("denies teachers, accepts leaders to read", async () => {
    const r = await addHoliday(actor("TEACHER"), { title: "Eid", from: "2027-03-10", to: "2027-03-10" });
    expect(r.ok).toBe(false);
    expect(await SchoolHoliday.countDocuments({ institutionId: A_ID })).toBe(0);
    expect(await getCalendarPage(actor("TEACHER"))).not.toBeNull();
    expect(await getCalendarPage(actor("GUARDIAN"))).toBeNull();
  });

  it("reports a holiday day status for this school only", async () => {
    await addHoliday(actor("ADMIN"), { title: "Eid", from: "2027-03-10", to: "2027-03-12" });
    expect(await getDayStatus(A_ID, "2027-03-11")).toEqual({ kind: "HOLIDAY", title: "Eid" });
    expect(await getDayStatus(A_ID, "2027-03-13")).toBeNull();
    expect(await getDayStatus(B_ID, "2027-03-11")).toBeNull();
  });

  it("rejects bad dates and ranges", async () => {
    expect((await addHoliday(actor("ADMIN"), { title: "X1", from: "2027-02-30", to: "2027-02-30" })).ok).toBe(false);
    expect((await addHoliday(actor("ADMIN"), { title: "Back", from: "2027-03-10", to: "2027-03-01" })).ok).toBe(false);
    expect((await addHoliday(actor("ADMIN"), { title: "Long", from: "2027-01-01", to: "2027-06-01" })).ok).toBe(false);
  });

  it("keeps schools apart", async () => {
    await addHoliday(actor("ADMIN"), { title: "Eid", from: "2027-03-10", to: "2027-03-10" });
    expect(await listHolidayRanges(B_ID)).toEqual([]);
    const id = (await SchoolHoliday.findOne({ institutionId: A_ID }).lean())!._id;
    expect((await removeHoliday(actor("ADMIN", B_ID), String(id))).ok).toBe(false);
    expect(await SchoolHoliday.countDocuments({ institutionId: A_ID })).toBe(1);
  });

  it("removes by id, rejects bad and operator ids", async () => {
    await addHoliday(actor("PRINCIPAL"), { title: "Eid", from: "2027-03-10", to: "2027-03-10" });
    const id = String((await SchoolHoliday.findOne({ institutionId: A_ID }).lean())!._id);
    expect((await removeHoliday(actor("TEACHER"), id)).ok).toBe(false);
    expect((await removeHoliday(actor("ADMIN"), "nope")).ok).toBe(false);
    expect((await removeHoliday(actor("ADMIN"), { $ne: null })).ok).toBe(false);
    expect(await removeHoliday(actor("ADMIN"), id)).toEqual({ ok: true });
    expect((await removeHoliday(actor("ADMIN"), id)).ok).toBe(false);
    expect(await AuditEvent.countDocuments({ institutionId: A_ID, action: "HOLIDAY_REMOVED" })).toBe(1);
  });

  it("allows one row when the same holiday is added twice at once", async () => {
    const input = { title: "Eid", from: "2027-03-10", to: "2027-03-12" };
    const rs = await Promise.all(Array.from({ length: 4 }, () => addHoliday(actor("ADMIN"), input)));
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(await SchoolHoliday.countDocuments({ institutionId: A_ID })).toBe(1);
  });
});
