import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AuditEvent, Goal, Membership, MonthPlan, YearGoal } from "@schoolos/db";
import { assignPlanGoal, boardCount, closePlan, createYearGoal, getPlanDetail, getPlansPage, pushPlanToBoard, savePlan, setYearGoalStatus } from "@/server/plans";
import { setGoalDone } from "@/server/goals";
import { todayInDhaka } from "@/server/dates";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), year = oid();
const m = { owner: oid(), principal: oid(), vp: oid(), t1: oid(), t2: oid(), foreignT: oid() };
const as = (id: mongoose.Types.ObjectId, role: string, institutionId = school) => ({ institutionId, membershipId: id, role });
const owner = as(m.owner, "OWNER"), principal = as(m.principal, "PRINCIPAL"), vp = as(m.vp, "VICE_PRINCIPAL"), t1 = as(m.t1, "TEACHER"), foreignOwner = as(oid(), "OWNER", other);
const now = todayInDhaka().slice(0, 7);
const plan = (over: Record<string, unknown> = {}) => ({ academicYearId: String(year), month: now, title: "Exam month", summary: "Finish exams", ...over });
const planDoc = async () => (await MonthPlan.findOne({ institutionId: school, month: now }).lean()) as unknown as { _id: unknown; version: number };

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await Promise.all([MonthPlan, Goal].map((x) => x.syncIndexes())); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([AcademicYear, YearGoal, MonthPlan, Goal, Membership, AuditEvent].map((x) => x.collection.deleteMany({})));
  const y = Number(now.slice(0, 4));
  await AcademicYear.collection.insertOne({ _id: year, institutionId: school, name: "Year", startsOn: `${y}-01-01`, endsOn: `${y + 1}-12-31`, isCurrent: true });
  await Membership.collection.insertMany([
    { _id: m.owner, institutionId: school, clerkUserId: "o", role: "OWNER", active: true },
    { _id: m.principal, institutionId: school, clerkUserId: "p", role: "PRINCIPAL", active: true },
    { _id: m.vp, institutionId: school, clerkUserId: "v", role: "VICE_PRINCIPAL", active: true },
    { _id: m.t1, institutionId: school, clerkUserId: "t1", role: "TEACHER", active: true },
    { _id: m.t2, institutionId: school, clerkUserId: "t2", role: "TEACHER", active: true },
    { _id: m.foreignT, institutionId: other, clerkUserId: "f", role: "TEACHER", active: true },
  ]);
});

describe("yearly goals and monthly plans", () => {
  it("founders set yearly goals; VP, teachers and other schools cannot", async () => {
    expect((await createYearGoal(owner, { academicYearId: String(year), title: "Open a girls campus" })).ok).toBe(true);
    expect((await createYearGoal(vp, { academicYearId: String(year), title: "Nope goal" })).ok).toBe(false);
    expect((await createYearGoal(t1, { academicYearId: String(year), title: "Nope goal" })).ok).toBe(false);
    expect((await createYearGoal(foreignOwner, { academicYearId: String(year), title: "Other school" })).ok).toBe(false);
    expect(await YearGoal.countDocuments({ institutionId: school })).toBe(1);
    const g = (await YearGoal.findOne({ institutionId: school }).lean()) as unknown as { _id: unknown; version: number };
    expect((await setYearGoalStatus(owner, String(g._id), "ACHIEVED", g.version)).ok).toBe(true);
    expect((await setYearGoalStatus(owner, String(g._id), "OPEN", g.version)).ok).toBe(false); // stale version
  });
  it("one plan per month; edits are versioned and audited; months outside the year refused", async () => {
    expect((await savePlan(principal, plan())).ok).toBe(true);
    const p = await planDoc();
    expect((await savePlan(owner, plan({ title: "Exam month v2" }), p.version)).ok).toBe(true);
    expect((await savePlan(owner, plan({ title: "Stale edit" }), p.version)).ok).toBe(false);
    expect(await MonthPlan.countDocuments({ institutionId: school })).toBe(1);
    expect((await savePlan(owner, plan({ month: "1999-01" }))).ok).toBe(false);
    expect((await savePlan(vp, plan({ month: `${now.slice(0, 4)}-02` }))).ok).toBe(false);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "PLAN_EDITED" })).toBe(1);
  });
  it("a draft is hidden from the VP until it is pushed to the board; only a draft can be pushed", async () => {
    await savePlan(owner, plan());
    const p = await planDoc();
    expect((await getPlansPage(vp))?.months.find((x) => x.month === now)?.plan).toBeNull();
    expect(await getPlanDetail(vp, String(p._id))).toBeNull();
    expect(await boardCount(vp)).toBe(0);
    expect((await pushPlanToBoard(vp, String(p._id))).ok).toBe(false);
    expect((await pushPlanToBoard(owner, String(p._id))).ok).toBe(true);
    expect((await pushPlanToBoard(owner, String(p._id))).ok).toBe(false);
    expect(await boardCount(vp)).toBe(1);
    expect((await getPlanDetail(vp, String(p._id)))?.plan.title).toBe("Exam month");
    expect((await getPlansPage(vp))?.yearGoals).toEqual([]); // VP does not see yearly goals
    expect(await getPlansPage(t1)).toBeNull();
    expect(await getPlanDetail(foreignOwner, String(p._id))).toBeNull();
  });
  it("VP hands plan goals to teachers; progress counts done over total; only below own rank", async () => {
    await savePlan(owner, plan());
    const p = await planDoc();
    expect((await assignPlanGoal(vp, String(p._id), { title: "Mark all papers", forRole: "TEACHER" })).ok).toBe(false); // still a draft
    await pushPlanToBoard(owner, String(p._id));
    expect(await assignPlanGoal(vp, String(p._id), { title: "Mark all papers", forRole: "TEACHER" })).toEqual({ ok: true, created: 2, people: 2 });
    expect(await assignPlanGoal(vp, String(p._id), { title: "Mark all papers", forRole: "TEACHER" })).toEqual({ ok: true, created: 0, people: 2 });
    expect((await assignPlanGoal(vp, String(p._id), { title: "Boss goal", forMembershipIds: [String(m.principal)] })).ok).toBe(false);
    expect((await assignPlanGoal(vp, String(p._id), { title: "Cross school", forMembershipIds: [String(m.foreignT)] })).ok).toBe(false);
    expect((await assignPlanGoal(vp, String(p._id), { title: "No target" })).ok).toBe(false);
    expect((await assignPlanGoal(t1, String(p._id), { title: "Teacher tries", forRole: "TEACHER" })).ok).toBe(false);
    const mine = (await Goal.findOne({ institutionId: school, membershipId: m.t1, planId: p._id }).lean()) as unknown as { _id: unknown };
    await setGoalDone(t1, String(mine._id), true);
    expect((await getPlanDetail(vp, String(p._id)))?.plan.progress).toEqual({ done: 1, total: 2, remaining: 1, percent: 50 });
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "PLAN_GOAL_ASSIGNED" })).toBe(2);
  });
  it("year goal progress sums its linked plans; closing ends hand-outs", async () => {
    await createYearGoal(owner, { academicYearId: String(year), title: "Better results" });
    const g = (await YearGoal.findOne({ institutionId: school }).lean()) as unknown as { _id: unknown };
    await savePlan(owner, plan({ yearGoalId: String(g._id) }));
    const p = await planDoc();
    await pushPlanToBoard(owner, String(p._id));
    await assignPlanGoal(principal, String(p._id), { title: "Revision classes", forRole: "TEACHER" });
    const row = (await getPlansPage(owner))?.yearGoals[0];
    expect(row).toMatchObject({ plans: 1, progress: { total: 2, done: 0, percent: 0 } });
    expect((await closePlan(vp, String(p._id))).ok).toBe(false);
    expect((await closePlan(owner, String(p._id))).ok).toBe(true);
    expect((await assignPlanGoal(principal, String(p._id), { title: "Late goal", forRole: "TEACHER" })).ok).toBe(false);
    expect((await savePlan(owner, plan({ title: "Edit closed" }))).ok).toBe(false);
  });
  it("gaps list the months ahead with no plan", async () => {
    const g = (await getPlansPage(owner))?.gaps ?? [];
    expect(g).toContain(now);
    await savePlan(owner, plan());
    expect((await getPlansPage(owner))?.gaps).not.toContain(now);
  });
});
