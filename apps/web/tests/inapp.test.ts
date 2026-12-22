import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { InAppNotice, Membership, Task } from "@schoolos/db";
import { markAllNoticesRead, markNoticeRead, myNotices, unreadNoticeCount } from "@/server/inapp";
import { acceptOffer, createTask, declineOffer, inviteStaff, releaseTask, withdrawOffer } from "@/server/tasks";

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
