import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { InAppNotice, Membership, Task } from "@schoolos/db";
import { markAllNoticesRead, markNoticeRead, myNotices, unreadNoticeCount } from "@/server/inapp";
import { acceptOffer, createTask, declineOffer, inviteStaff, moveTask, releaseTask, remindDueTasks, withdrawOffer } from "@/server/tasks";
import { todayInDhaka } from "@/server/dates";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const as = (role: string, institutionId = school, membershipId = oid()) => ({ institutionId, membershipId, role });
const boss = as("PRINCIPAL"), ann = as("TEACHER"), bob = as("TEACHER"), stranger = as("TEACHER", other);

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([InAppNotice, Task, Membership].map((m) => m.syncIndexes()));
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([InAppNotice, Task, Membership].map((m) => m.collection.deleteMany({})));
  let n = 0;
  for (const a of [boss, ann, bob]) await Membership.collection.insertOne({ _id: a.membershipId, institutionId: school, clerkUserId: `u${n++}`, role: a.role, active: true });
});

const newTask = async () => {
  const r = await createTask(boss, { title: "Print admit cards", priority: "NORMAL" });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const kinds = async (who: typeof ann) => (await myNotices(who)).map((x) => x.kind).sort();

describe("in-app task notices", () => {
  it("an invitation notifies the invitee only, in the same step as the change", async () => {
    const id = await newTask();
    expect(await inviteStaff(boss, id, String(ann.membershipId))).toEqual({ ok: true });
    expect(await kinds(ann)).toEqual(["TASK_INVITED"]);
    expect(await kinds(boss)).toEqual([]);
    expect(await kinds(bob)).toEqual([]);
    expect(await unreadNoticeCount(ann)).toBe(1);
    expect((await myNotices(ann))[0]).toMatchObject({ title: "Print admit cards", taskId: id, read: false });
  });

  it("inviting someone else withdraws from the first person, and a failed invite writes nothing", async () => {
    const id = await newTask();
    await inviteStaff(boss, id, String(ann.membershipId));
    await inviteStaff(boss, id, String(bob.membershipId));
    expect(await kinds(ann)).toEqual(["TASK_INVITED", "TASK_WITHDRAWN"]);
    expect(await kinds(bob)).toEqual(["TASK_INVITED"]);
    const before = await InAppNotice.countDocuments({ institutionId: school });
    expect((await inviteStaff(boss, id, String(oid()))).ok).toBe(false);
    expect((await inviteStaff(ann, id, String(bob.membershipId))).ok).toBe(false);
    expect(await InAppNotice.countDocuments({ institutionId: school })).toBe(before);
  });

  it("withdraw, accept, decline and release tell the right person", async () => {
    const a = await newTask();
    await inviteStaff(boss, a, String(ann.membershipId));
    await withdrawOffer(boss, a);
    expect(await kinds(ann)).toEqual(["TASK_INVITED", "TASK_WITHDRAWN"]);

    const b = await newTask();
    await inviteStaff(boss, b, String(bob.membershipId));
    expect(await acceptOffer(bob, b)).toEqual({ ok: true });
    expect(await kinds(boss)).toEqual(["TASK_ACCEPTED"]);
    expect(await releaseTask(boss, b, "Bob is away today")).toEqual({ ok: true });
    expect(await kinds(bob)).toEqual(["TASK_INVITED", "TASK_RELEASED"]);

    const c = await newTask();
    await inviteStaff(boss, c, String(ann.membershipId));
    expect(await declineOffer(ann, c, "busy")).toEqual({ ok: true });
    expect(await kinds(boss)).toEqual(["TASK_ACCEPTED", "TASK_DECLINED"]);
  });

  it("a stale accept notifies nobody", async () => {
    const id = await newTask();
    await inviteStaff(boss, id, String(ann.membershipId));
    expect((await acceptOffer(bob, id)).ok).toBe(false);
    expect(await kinds(boss)).toEqual([]);
  });

  it("read marks are per person: your own, once, never another's, never another school's", async () => {
    const id = await newTask();
    await inviteStaff(boss, id, String(ann.membershipId));
    const [n] = await myNotices(ann);
    expect(await markNoticeRead(bob, n.id)).toEqual({ ok: false });
    expect(await markNoticeRead({ ...ann, institutionId: other }, n.id)).toEqual({ ok: false });
    expect(await markNoticeRead(ann, "nope")).toEqual({ ok: false });
    expect(await unreadNoticeCount(ann)).toBe(1);
    expect(await markNoticeRead(ann, n.id)).toEqual({ ok: true });
    expect(await markNoticeRead(ann, n.id)).toEqual({ ok: false });
    expect(await unreadNoticeCount(ann)).toBe(0);
  });

  it("mark all read touches only your own unread notes", async () => {
    const x = await newTask(), y = await newTask();
    await inviteStaff(boss, x, String(ann.membershipId));
    await inviteStaff(boss, y, String(ann.membershipId));
    await inviteStaff(boss, await newTask(), String(bob.membershipId));
    expect(await markAllNoticesRead(ann)).toEqual({ ok: true, changed: 2 });
    expect(await unreadNoticeCount(ann)).toBe(0);
    expect(await unreadNoticeCount(bob)).toBe(1);
    expect(await markAllNoticesRead(stranger)).toEqual({ ok: true, changed: 0 });
  });

  it("another school sees none of it", async () => {
    await inviteStaff(boss, await newTask(), String(ann.membershipId));
    expect(await myNotices({ ...ann, institutionId: other })).toEqual([]);
    expect(await unreadNoticeCount({ ...ann, institutionId: other })).toBe(0);
  });
});

describe("complete, cancel and due reminders", () => {
  const accepted = async (who: typeof ann) => { const id = await newTask(); await inviteStaff(boss, id, String(who.membershipId)); await acceptOffer(who, id); return id; };

  it("completing tells the creator, not the person who did it", async () => {
    const id = await accepted(ann);
    expect(await moveTask(ann, id, "COMPLETE")).toEqual({ ok: true });
    expect(await kinds(boss)).toEqual(["TASK_ACCEPTED", "TASK_COMPLETED"].sort());
    expect(await kinds(ann)).toEqual(["TASK_INVITED"]);
  });

  it("cancelling tells the assignee or the open offeree, never the person cancelling", async () => {
    const a = await accepted(ann);
    expect(await moveTask(boss, a, "CANCEL")).toEqual({ ok: true });
    expect(await kinds(ann)).toEqual(["TASK_CANCELLED", "TASK_INVITED"]);
    const b = await newTask();
    await inviteStaff(boss, b, String(bob.membershipId));
    expect(await moveTask(boss, b, "CANCEL")).toEqual({ ok: true });
    expect(await kinds(bob)).toEqual(["TASK_CANCELLED", "TASK_INVITED"]);
    expect((await kinds(boss)).includes("TASK_CANCELLED")).toBe(false);
    expect(await moveTask(boss, b, "CANCEL")).toMatchObject({ ok: false });
    expect(await kinds(bob)).toEqual(["TASK_CANCELLED", "TASK_INVITED"]);
  });

  it("a due or overdue task is reminded once per school day, only to its assignee", async () => {
    const today = todayInDhaka();
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const late = await accepted(ann), soon = await accepted(ann), notYet = await accepted(bob);
    await Task.collection.updateOne({ _id: new mongoose.Types.ObjectId(late) }, { $set: { dueDay: yesterday } });
    await Task.collection.updateOne({ _id: new mongoose.Types.ObjectId(soon) }, { $set: { dueDay: today } });
    await Task.collection.updateOne({ _id: new mongoose.Types.ObjectId(notYet) }, { $set: { dueDay: tomorrow } });
    expect(await remindDueTasks(other, today)).toEqual({ reminded: 0 });
    expect(await remindDueTasks(school, today)).toEqual({ reminded: 2 });
    expect(await remindDueTasks(school, today)).toEqual({ reminded: 0 });
    expect((await kinds(ann)).filter((k) => k === "TASK_DUE")).toHaveLength(2);
    expect((await kinds(bob)).includes("TASK_DUE")).toBe(false);
    expect(await remindDueTasks(school, tomorrow)).toEqual({ reminded: 3 });
  });
});
