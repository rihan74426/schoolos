import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { can, goalInputSchema, monthsOfYear, planAssignable, planGaps, planInputSchema, planProgress, titleKey, yearGoalSchema } from "@schoolos/core";
import { ROLE_RANK } from "@schoolos/core";
import { AcademicYear, AuditEvent, Goal, Membership, MonthPlan, Staff, YearGoal, withOptionalTransaction, tenantBulkWrite } from "@schoolos/db";
import type { Actor } from "./auth";
import { todayInDhaka } from "./dates";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const isId = (v: unknown) => mongoose.isObjectIdOrHexString(v);
const oid = (v: unknown) => new mongoose.Types.ObjectId(String(v));
const MAX_TARGETS = 300;
type Year = { _id: unknown; name: string; startsOn: string; endsOn: string; isCurrent: boolean };
type Plan = { _id: unknown; academicYearId: unknown; month: string; title: string; summary: string; yearGoalId?: unknown; status: string; version: number };
type YGoal = { _id: unknown; title: string; description: string; status: string; version: number };

async function audit(txn: ClientSession | null, actor: Actor, action: string, entityType: string, entityId: unknown, metadata: Record<string, unknown>) {
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action, entityType, entityId: String(entityId), metadata }], txn ? { session: txn } : {});
}

/** done and total of the goals handed out under each plan. */
async function counts(actor: Actor, planIds: unknown[]) {
  if (!planIds.length) return new Map<string, { done: number; total: number }>();
  const rows = (await Goal.aggregate([
    { $match: { institutionId: oid(actor.institutionId), planId: { $in: planIds.map(oid) } } },
    { $group: { _id: "$planId", total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ["$status", "DONE"] }, 1, 0] } } } },
  ])) as Array<{ _id: unknown; total: number; done: number }>;
  return new Map(rows.map((r) => [String(r._id), { done: r.done, total: r.total }]));
}

const yearOf = async (actor: Actor, yearId: unknown) =>
  (isId(yearId) ? await AcademicYear.findOne({ _id: yearId, institutionId: actor.institutionId }).lean() : await AcademicYear.findOne({ institutionId: actor.institutionId, isCurrent: true }).lean()) as unknown as Year | null;

export async function createYearGoal(actor: Actor, input: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "plans:set")) return fail("Only the owner, admin and principal set yearly goals.");
  const p = yearGoalSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the goal.");
  if (!(await yearOf(actor, p.data.academicYearId))) return fail("Academic year not found");
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const [g] = await YearGoal.create([{ ...p.data, institutionId: actor.institutionId, createdByMembershipId: actor.membershipId }], txn ? { session: txn } : {});
    await audit(txn, actor, "YEAR_GOAL_SET", "YearGoal", g._id, { title: p.data.title, academicYearId: p.data.academicYearId });
  });
  return { ok: true };
}

/** Mark a yearly goal achieved or open again. Guarded by version, so two leaders cannot overwrite each other unseen. */
export async function setYearGoalStatus(actor: Actor, goalId: unknown, status: string, version: number): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "plans:set")) return fail("Only the owner, admin and principal change yearly goals.");
  if (!isId(goalId) || !["OPEN", "ACHIEVED"].includes(status)) return fail("Goal not found");
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
    const before = (await YearGoal.findOneAndUpdate({ _id: goalId, institutionId: actor.institutionId, version }, { $set: { status }, $inc: { version: 1 } }, { new: false, ...(txn ? { session: txn } : {}) }).lean()) as unknown as YGoal | null;
    if (!before) return fail("This goal changed meanwhile. Reload and try again.");
    await audit(txn, actor, "YEAR_GOAL_STATUS", "YearGoal", goalId, { before: before.status, after: status });
    return { ok: true };
  });
}

/** One plan per month. Saving a month that has a plan edits it (not once closed); the version must match. */
export async function savePlan(actor: Actor, input: unknown, version?: number): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "plans:set")) return fail("Only the owner, admin and principal write monthly plans.");
  const parsed = planInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the plan.");
  const p = parsed.data;
  const { institutionId } = actor;
  const year = await yearOf(actor, p.academicYearId);
  if (!year) return fail("Academic year not found");
  if (!monthsOfYear(year.startsOn, year.endsOn).includes(p.month)) return fail("That month is outside the academic year.");
  if (p.yearGoalId && !(await YearGoal.exists({ _id: p.yearGoalId, institutionId, academicYearId: year._id }))) return fail("Choose a yearly goal of this year.");
  const existing = (await MonthPlan.findOne({ institutionId, academicYearId: year._id, month: p.month }).lean()) as unknown as Plan | null;
  try {
    return await withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
      const opts = txn ? { session: txn } : {};
      if (!existing) {
        const [plan] = await MonthPlan.create([{ institutionId, academicYearId: year._id, month: p.month, title: p.title, summary: p.summary, yearGoalId: p.yearGoalId, createdByMembershipId: actor.membershipId }], opts);
        await audit(txn, actor, "PLAN_CREATED", "MonthPlan", plan._id, { month: p.month, title: p.title });
        return { ok: true };
      }
      if (existing.status === "CLOSED") return fail("A closed plan cannot be edited.");
      const upd = await MonthPlan.findOneAndUpdate({ _id: existing._id, institutionId, version: version ?? existing.version, status: { $ne: "CLOSED" } }, { $set: { title: p.title, summary: p.summary, yearGoalId: p.yearGoalId ?? null }, $inc: { version: 1 } }, { new: false, ...opts }).lean();
      if (!upd) return fail("This plan changed meanwhile. Reload and try again.");
      await audit(txn, actor, "PLAN_EDITED", "MonthPlan", existing._id, { month: p.month, before: { title: existing.title, summary: existing.summary }, after: { title: p.title, summary: p.summary } });
      return { ok: true };
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return fail("This month already has a plan. Reload.");
    throw e;
  }
}

/** Push a draft plan to the front board, where vice principals pick it up. Only DRAFT moves. */
export async function pushPlanToBoard(actor: Actor, planId: unknown): Promise<Fail | { ok: true }> {
  return setPlanStatus(actor, planId, "DRAFT", "ON_BOARD", "PLAN_BOARDED");
}
export async function closePlan(actor: Actor, planId: unknown): Promise<Fail | { ok: true }> {
  return setPlanStatus(actor, planId, "ON_BOARD", "CLOSED", "PLAN_CLOSED");
}
async function setPlanStatus(actor: Actor, planId: unknown, from: string, to: string, action: string): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "plans:set")) return fail("Only the owner, admin and principal move plans.");
  if (!isId(planId)) return fail("Plan not found");
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
    const set = to === "ON_BOARD" ? { status: to, boardedAt: new Date(), boardedByMembershipId: actor.membershipId } : { status: to };
    const res = (await MonthPlan.findOneAndUpdate({ _id: planId, institutionId: actor.institutionId, status: from }, { $set: set, $inc: { version: 1 } }, { new: true, ...(txn ? { session: txn } : {}) }).lean()) as unknown as Plan | null;
    if (!res) return fail(`Plan not found or not ${from === "DRAFT" ? "a draft" : "on the board"}.`);
    await audit(txn, actor, action, "MonthPlan", planId, { month: res.month, title: res.title });
    return { ok: true };
  });
}

/**
 * Hand a goal from a plan on the board to a team: everyone of one role below you, or chosen people. Allowed for the roles that work plans
 * (owner, admin, principal, vice principal), only for people of lower rank, only in the plan's month window. Repeating adds nothing.
 */
export async function assignPlanGoal(actor: Actor, planId: unknown, input: unknown): Promise<Fail | { ok: true; created: number; people: number }> {
  if (!can(actor.role, "plans:work")) return fail("You cannot hand out plan goals.");
  if (!isId(planId)) return fail("Plan not found");
  const { institutionId } = actor;
  const plan = (await MonthPlan.findOne({ _id: planId, institutionId }).lean()) as unknown as Plan | null;
  if (!plan || plan.status !== "ON_BOARD") return fail("Plan not found or not on the board.");
  const today = todayInDhaka();
  if (!planAssignable(plan.month, today)) return fail("Goals can be handed out in the plan's month, or the month before it.");
  const parsed = goalInputSchema.safeParse({ ...(input as object), period: "MONTH", periodKey: plan.month });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the goal.");
  const g = parsed.data;
  if (!g.forRole && !g.forMembershipIds?.length) return fail("Choose a role or people to give the goal to.");
  if (g.plannedDay && (g.plannedDay < today || g.plannedDay.slice(0, 7) !== plan.month)) return fail("Choose a day inside the plan's month, not in the past.");
  const filter = g.forRole ? { institutionId, active: true, role: g.forRole } : { institutionId, active: true, _id: { $in: g.forMembershipIds } };
  const found = (await Membership.find(filter, "role").limit(MAX_TARGETS + 1).lean()) as unknown as Array<{ _id: unknown; role: string }>;
  if (found.length > MAX_TARGETS) return fail("Too many people at once.");
  if (g.forMembershipIds && found.length !== new Set(g.forMembershipIds).size) return fail("Choose people from this school.");
  if (!found.length) return fail("Nobody has that role yet.");
  if (found.some((m) => !(m.role in ROLE_RANK) || ROLE_RANK[m.role as keyof typeof ROLE_RANK] >= ROLE_RANK[actor.role as keyof typeof ROLE_RANK] || ROLE_RANK[m.role as keyof typeof ROLE_RANK] === 0)) return fail("You can hand goals only to staff of a lower rank.");
  const key = titleKey(g.title);
  const created = await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const res = await tenantBulkWrite(Goal, institutionId, found.map((m) => ({
      updateOne: {
        filter: { institutionId, membershipId: m._id, period: "MONTH", periodKey: plan.month, titleKey: key },
        update: { $setOnInsert: { title: g.title, plannedDay: g.plannedDay, source: "ASSIGNED", createdByMembershipId: actor.membershipId, status: "OPEN", note: "", planId: plan._id } },
        upsert: true,
      },
    })), opts);
    await audit(txn, actor, "PLAN_GOAL_ASSIGNED", "MonthPlan", plan._id, { month: plan.month, title: g.title, people: found.length, created: res.upsertedCount, role: g.forRole ?? null });
    return res.upsertedCount;
  });
  return { ok: true, created, people: found.length };
}

type Prog = ReturnType<typeof planProgress>;
export type PlanRow = { id: string; month: string; title: string; summary: string; status: string; version: number; yearGoalId: string | null; progress: Prog };
export type YearGoalRow = { id: string; title: string; description: string; status: string; version: number; plans: number; progress: Prog };
export type PlansPage = {
  year: { id: string; name: string }; years: Array<{ id: string; name: string }>;
  canSet: boolean; yearGoals: YearGoalRow[]; months: Array<{ month: string; plan: PlanRow | null }>; gaps: string[]; board: PlanRow[];
};

/** Leadership sees everything. A vice principal sees only plans that were pushed to the board. */
export async function getPlansPage(actor: Actor, yearId?: unknown): Promise<PlansPage | null> {
  if (!can(actor.role, "plans:work")) return null;
  const { institutionId } = actor;
  const [year, years] = await Promise.all([yearOf(actor, yearId), AcademicYear.find({ institutionId }).sort({ startsOn: -1 }).lean() as unknown as Promise<Year[]>]);
  if (!year) return null;
  const canSet = can(actor.role, "plans:set");
  const plans = (await MonthPlan.find({ institutionId, academicYearId: year._id, ...(canSet ? {} : { status: "ON_BOARD" }) }).lean()) as unknown as Plan[];
  const c = await counts(actor, plans.map((p) => p._id));
  const row = (p: Plan): PlanRow => ({ id: String(p._id), month: p.month, title: p.title, summary: p.summary, status: p.status, version: p.version, yearGoalId: p.yearGoalId ? String(p.yearGoalId) : null, progress: planProgress(c.get(String(p._id)) ?? { done: 0, total: 0 }) });
  const rows = plans.map(row).sort((a, b) => a.month.localeCompare(b.month));
  const months = monthsOfYear(year.startsOn, year.endsOn);
  let yearGoals: YearGoalRow[] = [];
  if (canSet) {
    const goals = (await YearGoal.find({ institutionId, academicYearId: year._id }).sort({ createdAt: 1 }).lean()) as unknown as YGoal[];
    yearGoals = goals.map((g) => {
      const linked = rows.filter((r) => r.yearGoalId === String(g._id));
      const sum = linked.reduce((a, r) => ({ done: a.done + r.progress.done, total: a.total + r.progress.total }), { done: 0, total: 0 });
      return { id: String(g._id), title: g.title, description: g.description, status: g.status, version: g.version, plans: linked.length, progress: planProgress(sum) };
    });
  }
  return {
    year: { id: String(year._id), name: year.name }, years: years.map((y) => ({ id: String(y._id), name: y.name })),
    canSet, yearGoals,
    months: months.map((m) => ({ month: m, plan: rows.find((r) => r.month === m) ?? null })),
    gaps: canSet ? planGaps({ months, planMonths: rows.map((r) => r.month), today: todayInDhaka() }) : [],
    board: rows.filter((r) => r.status === "ON_BOARD"),
  };
}

export type PlanDetail = { plan: PlanRow; assignable: boolean; goals: Array<{ id: string; title: string; person: string; role: string; done: boolean; plannedDay: string | null; note: string }>; roles: string[]; people: Array<{ id: string; name: string; role: string }> };

export async function getPlanDetail(actor: Actor, planId: unknown): Promise<PlanDetail | null> {
  if (!can(actor.role, "plans:work") || !isId(planId)) return null;
  const { institutionId } = actor;
  const plan = (await MonthPlan.findOne({ _id: planId, institutionId, ...(can(actor.role, "plans:set") ? {} : { status: "ON_BOARD" }) }).lean()) as unknown as Plan | null;
  if (!plan) return null;
  const goals = (await Goal.find({ institutionId, planId: plan._id }).sort({ title: 1 }).lean()) as unknown as Array<{ _id: unknown; membershipId: unknown; title: string; status: string; plannedDay?: string; note?: string }>;
  const people = (await Membership.find({ institutionId, active: true, role: { $in: ["ADMIN", "PRINCIPAL", "VICE_PRINCIPAL", "ACADEMIC_COORDINATOR", "TEACHER", "ACCOUNTS"] } }, "role").lean()) as unknown as Array<{ _id: unknown; role: string }>;
  const rank = (r: string) => ROLE_RANK[r as keyof typeof ROLE_RANK] ?? 0;
  const below = people.filter((m) => rank(m.role) < rank(actor.role));
  const staff = (await Staff.find({ institutionId, membershipId: { $in: people.map((m) => m._id) } }, "membershipId fullName").lean()) as unknown as Array<{ membershipId: unknown; fullName: string }>;
  const nameOf = new Map(staff.map((s) => [String(s.membershipId), s.fullName]));
  const roleOf = new Map(people.map((m) => [String(m._id), m.role]));
  const label = (id: unknown) => nameOf.get(String(id)) ?? (roleOf.get(String(id)) ?? "staff").replace(/_/g, " ").toLowerCase();
  const total = goals.length, done = goals.filter((g) => g.status === "DONE").length;
  return {
    plan: { id: String(plan._id), month: plan.month, title: plan.title, summary: plan.summary, status: plan.status, version: plan.version, yearGoalId: plan.yearGoalId ? String(plan.yearGoalId) : null, progress: planProgress({ done, total }) },
    assignable: plan.status === "ON_BOARD" && planAssignable(plan.month, todayInDhaka()),
    goals: goals.map((g) => ({ id: String(g._id), title: g.title, person: label(g.membershipId), role: roleOf.get(String(g.membershipId)) ?? "", done: g.status === "DONE", plannedDay: g.plannedDay ?? null, note: g.note ?? "" })),
    roles: [...new Set(below.map((m) => m.role))],
    people: below.map((m) => ({ id: String(m._id), name: label(m._id), role: m.role })),
  };
}

/** Dashboard: plans waiting on the board for a vice principal (or leadership) to work. */
export async function boardCount(actor: Actor): Promise<number> {
  if (!can(actor.role, "plans:work")) return 0;
  return MonthPlan.countDocuments({ institutionId: actor.institutionId, status: "ON_BOARD" });
}
