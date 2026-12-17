import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, Membership, Staff, Task } from "@schoolos/db";
import { acceptOffer, createTask, declineOffer, inviteStaff, listStaff, listTasks, moveTask, myTasks, releaseTask, withdrawOffer } from "@/server/tasks";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const owner = { institutionId: school, membershipId: oid(), role: "OWNER" };
const ann = { institutionId: school, membershipId: oid(), role: "TEACHER" };
const bob = { institutionId: school, membershipId: oid(), role: "ACCOUNTS" };
const guardian = { institutionId: school, membershipId: oid(), role: "GUARDIAN" };
const foreignOwner = { institutionId: other, membershipId: oid(), role: "OWNER" };

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Task.syncIndexes();
});
beforeEach(async () => {
  await Promise.all([Task, AuditEvent, Membership, Staff].map((m) => m.collection.deleteMany({})));
  for (const a of [owner, ann, bob, guardian]) await Membership.collection.insertOne({ _id: a.membershipId, institutionId: school, clerkUserId: String(a.membershipId), role: a.role, active: true });
  await Membership.collection.insertOne({ _id: foreignOwner.membershipId, institutionId: other, clerkUserId: "f", role: "OWNER", active: true });
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

const make = async (title = "Count exam papers") => { const r = await createTask(owner, { title, dueDay: "2099-01-01" }); if (!r.ok) throw new Error(r.error); return r.id; };
const row = (id: string) => Task.findOne({ _id: id, institutionId: school }).lean() as Promise<Record<string, any>>;

describe("create and read", () => {
  it("only managers create; a task starts unassigned with an audit event", async () => {
    expect((await createTask(ann, { title: "Anything" })).ok).toBe(false);
    expect((await createTask(guardian, { title: "Anything" })).ok).toBe(false);
    expect((await createTask(owner, { title: "x" })).ok).toBe(false);
    const id = await make();
    expect((await row(id)).status).toBe("UNASSIGNED");
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "TASK_CREATED", entityId: id })).toBe(1);
  });
  it("other schools see nothing; staff see only their own offers and work", async () => {
    const id = await make();
    expect(await listTasks(foreignOwner)).toEqual([]);
    expect(await listTasks(ann)).toEqual([]);
    await inviteStaff(owner, id, ann.membershipId);
    expect((await listTasks(ann)).map((t) => t.id)).toEqual([id]);
    expect(await listTasks(bob)).toEqual([]);
    expect(await listTasks(guardian)).toEqual([]);
    expect((await listTasks(owner, "awaiting")).length).toBe(1);
    expect((await listTasks(owner, "unassigned")).length).toBe(0);
  });
  it("lists staff from this school only, availability not set", async () => {
    await Staff.collection.insertOne({ institutionId: school, membershipId: ann.membershipId, fullName: "Ann", phone: "+8801700000000" });
    const staff = await listStaff(owner);
    expect(staff.map((s) => s.membershipId).sort()).toEqual([owner.membershipId, ann.membershipId, bob.membershipId].map(String).sort());
    expect(staff.every((s) => s.availability === null)).toBe(true);
    expect(staff.find((s) => s.membershipId === String(ann.membershipId))?.name).toBe("Ann");
    expect(await listStaff(ann)).toEqual([]);
  });
});

describe("offers", () => {
  it("an invitation does not set the assignee; accept does", async () => {
    const id = await make();
    expect((await inviteStaff(owner, id, ann.membershipId)).ok).toBe(true);
    let t = await row(id);
    expect(t.status).toBe("AWAITING");
    expect(t.assigneeMembershipId).toBeUndefined();
    expect((await myTasks(ann)).offers.length).toBe(1);
    expect((await acceptOffer(ann, id)).ok).toBe(true);
    t = await row(id);
    expect(t).toMatchObject({ status: "ACCEPTED" });
    expect(String(t.assigneeMembershipId)).toBe(String(ann.membershipId));
    expect(t.offer).toBeUndefined();
    expect((await myTasks(ann)).mine.length).toBe(1);
  });
  it("only the invited person can accept or decline; others get not found", async () => {
    const id = await make();
    await inviteStaff(owner, id, ann.membershipId);
    expect((await acceptOffer(bob, id)).ok).toBe(false);
    expect((await declineOffer(bob, id)).ok).toBe(false);
    expect((await acceptOffer(guardian, id)).ok).toBe(false);
    expect((await acceptOffer({ ...ann, institutionId: other }, id)).ok).toBe(false);
    expect((await row(id)).status).toBe("AWAITING");
  });
  it("decline returns the task to unassigned and keeps the history", async () => {
    const id = await make();
    await inviteStaff(owner, id, ann.membershipId);
    expect((await declineOffer(ann, id, "On leave")).ok).toBe(true);
    const t = await row(id);
    expect(t.status).toBe("UNASSIGNED");
    expect(t.events.map((e: { type: string }) => e.type)).toEqual(["CREATED", "INVITED", "DECLINED"]);
    expect((await declineOffer(ann, id, "x".repeat(201))).ok).toBe(false);
  });
  it("two people cannot own one task: second invite replaces the first, the old invitee cannot accept", async () => {
    const id = await make();
    await inviteStaff(owner, id, ann.membershipId);
    await inviteStaff(owner, id, bob.membershipId);
    expect((await acceptOffer(ann, id)).ok).toBe(false);
    expect((await acceptOffer(bob, id)).ok).toBe(true);
    const t = await row(id);
    expect(t.events.map((e: { type: string }) => e.type)).toEqual(["CREATED", "INVITED", "WITHDRAWN", "INVITED", "ACCEPTED"]);
  });
  it("concurrent accepts: exactly one wins", async () => {
    const id = await make();
    await inviteStaff(owner, id, ann.membershipId);
    const results = await Promise.all([acceptOffer(ann, id), acceptOffer(ann, id), acceptOffer(ann, id)]);
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect((await row(id)).events.filter((e: { type: string }) => e.type === "ACCEPTED").length).toBe(1);
  });
  it("an expired offer cannot be accepted", async () => {
    const id = await make();
    await inviteStaff(owner, id, ann.membershipId);
    await Task.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { "offer.expiresAt": new Date(Date.now() - 1000) } });
    const r = await acceptOffer(ann, id);
    expect(r.ok).toBe(false);
    expect((await myTasks(ann)).offers).toEqual([]);
    expect((await inviteStaff(owner, id, bob.membershipId)).ok).toBe(true);
  });
  it("withdraw needs a pending offer; guardians and unknown people cannot be invited", async () => {
    const id = await make();
    expect((await withdrawOffer(owner, id)).ok).toBe(false);
    expect((await inviteStaff(owner, id, guardian.membershipId)).ok).toBe(false);
    expect((await inviteStaff(owner, id, foreignOwner.membershipId)).ok).toBe(false);
    await inviteStaff(owner, id, ann.membershipId);
    expect((await withdrawOffer(ann, id)).ok).toBe(false);
    expect((await withdrawOffer(owner, id)).ok).toBe(true);
    expect((await row(id)).status).toBe("UNASSIGNED");
  });
});

describe("work", () => {
  it("assignee starts and completes; others cannot; release returns it to the pool", async () => {
    const id = await make();
    await inviteStaff(owner, id, ann.membershipId);
    await acceptOffer(ann, id);
    expect((await moveTask(bob, id, "START")).ok).toBe(false);
    expect((await moveTask(ann, id, "START")).ok).toBe(true);
    expect((await moveTask(ann, id, "CANCEL")).ok).toBe(false);
    expect((await releaseTask(ann, id)).ok).toBe(false);
    expect((await releaseTask(owner, id, "Ann is away")).ok).toBe(true);
    let t = await row(id);
    expect(t.status).toBe("UNASSIGNED");
    expect(t.assigneeMembershipId).toBeUndefined();
    await inviteStaff(owner, id, bob.membershipId);
    await acceptOffer(bob, id);
    expect((await moveTask(bob, id, "COMPLETE")).ok).toBe(true);
    t = await row(id);
    expect(t.status).toBe("COMPLETED");
    expect((await moveTask(owner, id, "CANCEL")).ok).toBe(false);
  });
  it("a manager can cancel; every change is audited; bad ids are not found", async () => {
    const id = await make();
    expect((await moveTask(owner, id, "CANCEL")).ok).toBe(true);
    expect(await AuditEvent.countDocuments({ institutionId: school, entityId: id })).toBe(2);
    for (const bad of ["nope", { $ne: 1 }, 12]) {
      expect((await acceptOffer(ann, bad)).ok).toBe(false);
      expect((await moveTask(owner, bad, "CANCEL")).ok).toBe(false);
      expect((await inviteStaff(owner, bad, ann.membershipId)).ok).toBe(false);
    }
    expect((await moveTask(foreignOwner, id, "CANCEL")).ok).toBe(false);
  });
});

describe("follow-up counts", () => {
  it("count unassigned, unanswered and overdue work for managers only, per school", async () => {
    const { followUpCounts, myDueCount } = await import("@/server/tasks");
    const a = await make("No owner");
    const b = await make("Waiting");
    await inviteStaff(owner, b, ann.membershipId);
    await Task.collection.updateOne({ _id: new mongoose.Types.ObjectId(b) }, { $set: { "offer.offeredAt": new Date(Date.now() - 3 * 86_400_000) } });
    const c = await createTask(owner, { title: "Late job", dueDay: "2000-01-01" });
    if (!c.ok) throw new Error(c.error);
    await inviteStaff(owner, c.id, bob.membershipId);
    await acceptOffer(bob, c.id);
    expect(a).toBeTruthy();
    expect(await followUpCounts(owner)).toEqual({ unassigned: 1, unanswered: 1, overdue: 1 });
    expect(await followUpCounts(ann)).toEqual({ unassigned: 0, unanswered: 0, overdue: 0 });
    expect(await followUpCounts(foreignOwner)).toEqual({ unassigned: 0, unanswered: 0, overdue: 0 });
    expect(await myDueCount(bob)).toBe(1);
    expect(await myDueCount(ann)).toBe(0);
  });
});
