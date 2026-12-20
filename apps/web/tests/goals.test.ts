import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, Goal, Membership } from "@schoolos/db";
import { sameWeekLastYear, weekStart } from "@schoolos/core";
import { addGoals, getGoalsPage, removeGoal, setGoalDone, weekGoalSummary } from "@/server/goals";
import { todayInDhaka } from "@/server/dates";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const m = { owner: oid(), principal: oid(), t1: oid(), t2: oid(), accounts: oid(), foreignT: oid() };
const as = (id: mongoose.Types.ObjectId, role: string, institutionId = school) => ({ institutionId, membershipId: id, role });
const owner = as(m.owner, "OWNER"), principal = as(m.principal, "PRINCIPAL"), t1 = as(m.t1, "TEACHER"), t2 = as(m.t2, "TEACHER");
const guardian = as(oid(), "GUARDIAN");
const today = todayInDhaka();
const wk = weekStart(today);
const week = (extra: Record<string, unknown> = {}) => ({ period: "WEEK", title: "Finish the routine", ...extra });

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await Goal.syncIndexes(); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([Goal, Membership, AuditEvent].map((x) => x.collection.deleteMany({})));
  await Membership.collection.insertMany([
    { _id: m.owner, institutionId: school, clerkUserId: "o", role: "OWNER", active: true },
    { _id: m.principal, institutionId: school, clerkUserId: "p", role: "PRINCIPAL", active: true },
    { _id: m.t1, institutionId: school, clerkUserId: "t1", role: "TEACHER", active: true },
    { _id: m.t2, institutionId: school, clerkUserId: "t2", role: "TEACHER", active: true },
    { _id: m.accounts, institutionId: school, clerkUserId: "a", role: "ACCOUNTS", active: true },
    { _id: m.foreignT, institutionId: other, clerkUserId: "f", role: "TEACHER", active: true },
  ]);
});

describe("goals", () => {
  it("anyone on staff sets their own goal; twice is one; guardians cannot", async () => {
    expect(await addGoals(t1, week())).toEqual({ ok: true, created: 1, people: 1 });
    expect(await addGoals(t1, week({ title: "  finish THE routine " }))).toEqual({ ok: true, created: 0, people: 1 });
    expect(await Goal.countDocuments({ institutionId: school, membershipId: m.t1 })).toBe(1);
    expect((await addGoals(guardian, week())).ok).toBe(false);
  });
  it("the same title can be set for week and month, and for next week, but not for a past or far week", async () => {
    expect((await addGoals(t1, { period: "MONTH", title: "Finish the routine" })).ok).toBe(true);
    const next = new Date(Date.parse(`${wk}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
    expect((await addGoals(t1, week({ periodKey: next }))).ok).toBe(true);
    const far = new Date(Date.parse(`${wk}T00:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
    const past = new Date(Date.parse(`${wk}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
    expect((await addGoals(t1, week({ periodKey: far }))).ok).toBe(false);
    expect((await addGoals(t1, week({ periodKey: past }))).ok).toBe(false);
  });
  it("a leader sets goals for everyone of a role in one go, audited; repeating adds nothing", async () => {
    expect(await addGoals(principal, week({ forRole: "TEACHER" }))).toEqual({ ok: true, created: 2, people: 2 });
    expect(await addGoals(principal, week({ forRole: "TEACHER" }))).toEqual({ ok: true, created: 0, people: 2 });
    expect(await Goal.countDocuments({ institutionId: school, source: "ASSIGNED" })).toBe(2);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "GOAL_ASSIGNED" })).toBe(2);
  });
  it("one person at a time; only downwards; never another school; teachers cannot assign", async () => {
    expect((await addGoals(principal, week({ forMembershipIds: [String(m.t1)] }))).ok).toBe(true);
    expect((await addGoals(principal, week({ forMembershipIds: [String(m.owner)] }))).ok).toBe(false);
    expect((await addGoals(principal, week({ forMembershipIds: [String(m.principal)] }))).ok).toBe(false);
    expect((await addGoals(principal, week({ forMembershipIds: [String(m.foreignT)] }))).ok).toBe(false);
    expect((await addGoals(owner, week({ forRole: "PRINCIPAL" }))).ok).toBe(true);
    expect((await addGoals(t1, week({ forMembershipIds: [String(m.t2)] }))).ok).toBe(false);
    expect((await addGoals(t1, week({ forRole: "ACCOUNTS" }))).ok).toBe(false);
  });
  it("only the owner ticks a goal; reopening clears the time", async () => {
    await addGoals(principal, week({ forMembershipIds: [String(m.t1)] }));
    const g = (await Goal.findOne({ institutionId: school, membershipId: m.t1 }).lean()) as unknown as { _id: unknown };
    expect((await setGoalDone(t2, String(g._id), true)).ok).toBe(false);
    expect((await setGoalDone(principal, String(g._id), true)).ok).toBe(false);
    expect((await setGoalDone(t1, String(g._id), true, "Printed and pinned")).ok).toBe(true);
    expect(((await Goal.findOne({ _id: g._id, institutionId: school }).lean()) as unknown as { status: string; note: string }).note).toBe("Printed and pinned");
    expect((await setGoalDone(t1, String(g._id), false)).ok).toBe(true);
    expect(((await Goal.findOne({ _id: g._id, institutionId: school }).lean()) as unknown as { status: string; doneAt?: Date }).doneAt).toBeUndefined();
    expect((await setGoalDone(t1, "nope", true)).ok).toBe(false);
  });
  it("remove: own open goal, or an open one you assigned; never done, never others'", async () => {
    await addGoals(t1, week());
    await addGoals(principal, week({ title: "Submit marks", forMembershipIds: [String(m.t1)] }));
    const own = (await Goal.findOne({ institutionId: school, membershipId: m.t1, source: "SELF" }).lean()) as unknown as { _id: unknown };
    const given = (await Goal.findOne({ institutionId: school, membershipId: m.t1, source: "ASSIGNED" }).lean()) as unknown as { _id: unknown };
    expect((await removeGoal(t2, String(own._id))).ok).toBe(false);
    expect((await removeGoal(t1, String(given._id))).ok).toBe(false); // assigned: only the assigner
    expect((await removeGoal(owner, String(given._id))).ok).toBe(false); // not the assigner
    expect((await removeGoal(principal, String(given._id))).ok).toBe(true);
    await setGoalDone(t1, String(own._id), true);
    expect((await removeGoal(t1, String(own._id))).ok).toBe(false);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "GOAL_REMOVED" })).toBe(1);
  });
  it("page: prompt, today, this week last year, team progress; other schools see nothing", async () => {
    expect((await weekGoalSummary(t1))?.total).toBe(0);
    await addGoals(t1, week({ plannedDay: today }));
    await Goal.collection.insertOne({ institutionId: school, membershipId: m.t1, period: "WEEK", periodKey: sameWeekLastYear(today), title: "Last year's goal", titleKey: "last year's goal", source: "SELF", createdByMembershipId: m.t1, status: "DONE", doneAt: new Date(), note: "ok" });
    const p = await getGoalsPage(t1);
    expect(p?.dueToday.map((g) => g.title)).toEqual(["Finish the routine"]);
    expect(p?.prompt).toBeNull();
    expect(p?.lastYear.done.map((g) => g.title)).toEqual(["Last year's goal"]);
    expect(p?.team).toEqual([]);
    const lead = await getGoalsPage(principal);
    expect(lead?.team.find((t) => t.membershipId === String(m.t1))).toMatchObject({ weekTotal: 1, weekDone: 0 });
    expect(lead?.team.find((t) => t.membershipId === String(m.foreignT))).toBeUndefined();
    expect(await getGoalsPage(guardian)).toBeNull();
    expect((await getGoalsPage(as(m.foreignT, "TEACHER", other)))?.week).toEqual([]);
  });
});
