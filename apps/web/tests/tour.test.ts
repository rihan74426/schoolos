import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { UserTour } from "@schoolos/db";
import { dismissTour, getTourState, saveTourProgress, startTour } from "@/server/tour";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const me = { institutionId: school, membershipId: oid() } as Parameters<typeof getTourState>[0];
const colleague = { institutionId: school, membershipId: oid() } as typeof me;
const elsewhere = { institutionId: other, membershipId: me.membershipId } as typeof me;

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await UserTour.syncIndexes(); });
beforeEach(() => UserTour.collection.deleteMany({}));
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("tour state", () => {
  it("starts empty, then follows start, progress and finish", async () => {
    expect(await getTourState(me)).toBeNull();
    await startTour(me);
    await saveTourProgress(me, 3, 7);
    expect(await getTourState(me)).toEqual({ status: "IN_PROGRESS", step: 3 });
    await saveTourProgress(me, 6, 7, "COMPLETED");
    expect(await getTourState(me)).toEqual({ status: "COMPLETED", step: 6 });
  });
  it("a late request cannot reopen or move a finished tour", async () => {
    await startTour(me);
    await saveTourProgress(me, 2, 7, "SKIPPED");
    await saveTourProgress(me, 5, 7);
    expect(await getTourState(me)).toEqual({ status: "SKIPPED", step: 2 });
  });
  it("replay restarts from the first stop", async () => {
    await startTour(me);
    await saveTourProgress(me, 6, 7, "COMPLETED");
    await startTour(me);
    expect(await getTourState(me)).toEqual({ status: "IN_PROGRESS", step: 0 });
  });
  it("explore-on-my-own never overwrites a tour already started", async () => {
    await startTour(me);
    await saveTourProgress(me, 4, 7);
    await dismissTour(me);
    expect(await getTourState(me)).toEqual({ status: "IN_PROGRESS", step: 4 });
    await dismissTour(colleague);
    expect(await getTourState(colleague)).toEqual({ status: "SKIPPED", step: 0 });
  });
  it("clamps bad step numbers and races create one row", async () => {
    await startTour(me);
    await saveTourProgress(me, 999, 7);
    expect((await getTourState(me))?.step).toBe(6);
    await saveTourProgress(me, -4, 7);
    expect((await getTourState(me))?.step).toBe(0);
    await saveTourProgress(me, Number.NaN, 7);
    expect((await getTourState(me))?.step).toBe(0);
    await UserTour.collection.deleteMany({});
    await Promise.all([startTour(me), startTour(me), dismissTour(me)]);
    expect(await UserTour.countDocuments({ institutionId: school, membershipId: me.membershipId })).toBe(1);
  });
  it("state is private to the person and the school", async () => {
    await startTour(me);
    expect(await getTourState(colleague)).toBeNull();
    expect(await getTourState(elsewhere)).toBeNull();
  });
});
