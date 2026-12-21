import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { can, canAssignTo, goalInputSchema, inPeriod, monthKey, nextMonthKey, periodKeyOf, planPrompt, sameWeekLastYear, titleKey, weekEnd, weekStart } from "@schoolos/core";
import { AuditEvent, Goal, Membership, Staff, withOptionalTransaction, tenantBulkWrite } from "@schoolos/db";
import type { Actor } from "./auth";
import { todayInDhaka } from "./dates";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const isId = (v: unknown) => mongoose.isObjectIdOrHexString(v);
const MAX_TARGETS = 300;
type Row = { _id: unknown; membershipId: unknown; period: string; periodKey: string; title: string; plannedDay?: string; source: string; status: string; note?: string; doneAt?: Date };

export type GoalView = { id: string; title: string; period: "WEEK" | "MONTH"; periodKey: string; plannedDay: string | null; assigned: boolean; done: boolean; note: string };
const view = (r: Row): GoalView => ({ id: String(r._id), title: r.title, period: r.period as "WEEK" | "MONTH", periodKey: r.periodKey, plannedDay: r.plannedDay ?? null, assigned: r.source === "ASSIGNED", done: r.status === "DONE", note: r.note ?? "" });

/** Set goals for yourself, or (leaders) for one or more people below you, or for everyone of one role. Past periods cannot be edited. */
export async function addGoals(actor: Actor, input: unknown): Promise<Fail | { ok: true; created: number; people: number }> {
  if (!can(actor.role, "goals:own")) return fail("You cannot set goals.");
  const parsed = goalInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the goal.");
  const g = parsed.data;
  const today = todayInDhaka();
  const current = periodKeyOf(g.period, today);
  const next = g.period === "WEEK" ? weekStart(new Date(Date.parse(`${weekEnd(today)}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) : nextMonthKey(today);
  const key = g.periodKey ?? current;
  if (key !== current && key !== next) return fail("Set goals for this " + (g.period === "WEEK" ? "week" : "month") + " or the next one.");
  if (g.plannedDay && (!inPeriod(g.period, key, g.plannedDay) || g.plannedDay < today)) return fail("Choose a day inside that " + (g.period === "WEEK" ? "week" : "month") + ", not in the past.");

  const { institutionId } = actor;
  let targets: Array<{ id: string; role: string }> = [{ id: String(actor.membershipId), role: actor.role }];
  if (g.forRole || g.forMembershipIds?.length) {
    if (!can(actor.role, "goals:assign")) return fail("Only the owner, admin and principal set goals for others.");
    const filter = g.forRole ? { institutionId, active: true, role: g.forRole } : { institutionId, active: true, _id: { $in: g.forMembershipIds } };
    const found = (await Membership.find(filter, "role").limit(MAX_TARGETS + 1).lean()) as unknown as Array<{ _id: unknown; role: string }>;
    if (found.length > MAX_TARGETS) return fail("Too many people at once.");
    if (g.forMembershipIds && found.length !== new Set(g.forMembershipIds).size) return fail("Choose people from this school.");
    if (!found.length) return fail("Nobody has that role yet.");
    if (found.some((m) => !canAssignTo(actor.role, m.role))) return fail("You can set goals only for roles below yours.");
    targets = found.map((m) => ({ id: String(m._id), role: m.role }));
  }
  const key2 = titleKey(g.title);
  const result = await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const res = await tenantBulkWrite(Goal, institutionId, targets.map((t) => ({
      updateOne: {
        filter: { institutionId, membershipId: t.id, period: g.period, periodKey: key, titleKey: key2 },
        update: { $setOnInsert: { title: g.title, plannedDay: g.plannedDay, source: t.id === String(actor.membershipId) ? "SELF" : "ASSIGNED", createdByMembershipId: actor.membershipId, status: "OPEN", note: "" } },
        upsert: true,
      },
    })), opts);
    if (targets.some((t) => t.id !== String(actor.membershipId))) {
      await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "GOAL_ASSIGNED", entityType: "Goal", entityId: key, metadata: { period: g.period, periodKey: key, title: g.title, people: targets.length, created: res.upsertedCount, role: g.forRole ?? null } }], opts);
    }
    return res.upsertedCount;
  });
  return { ok: true, created: result, people: targets.length };
}

/** Only the owner ticks a goal. The write is guarded by owner and tenant, so nobody else's goal can be changed. */
export async function setGoalDone(actor: Actor, goalId: unknown, done: boolean, note?: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "goals:own")) return fail("You cannot change goals.");
  if (!isId(goalId)) return fail("Goal not found");
  const text = typeof note === "string" ? note.trim().slice(0, 300) : "";
  const res = await Goal.updateOne({ _id: goalId, institutionId: actor.institutionId, membershipId: actor.membershipId }, done ? { $set: { status: "DONE", doneAt: new Date(), note: text } } : { $set: { status: "OPEN", note: text }, $unset: { doneAt: 1 } });
  return res.matchedCount ? { ok: true } : fail("Goal not found");
}

/** A person removes their own open goal; a leader removes an open goal they assigned. Done goals stay as a record. */
export async function removeGoal(actor: Actor, goalId: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "goals:own")) return fail("You cannot change goals.");
  if (!isId(goalId)) return fail("Goal not found");
  const { institutionId, membershipId } = actor;
  const gone = (await Goal.findOneAndDelete({ _id: goalId, institutionId, status: "OPEN", $or: [{ membershipId, source: "SELF" }, { createdByMembershipId: membershipId, source: "ASSIGNED" }] }).lean()) as unknown as Row | null;
  if (!gone) return fail("Goal not found, already done, or not yours to remove.");
  if (gone.source === "ASSIGNED") await AuditEvent.create({ institutionId, actorMembershipId: membershipId, action: "GOAL_REMOVED", entityType: "Goal", entityId: String(gone._id), metadata: { period: gone.period, periodKey: gone.periodKey, title: gone.title, forMembershipId: String(gone.membershipId) } });
  return { ok: true };
}

export type TeamRow = { membershipId: string; name: string; role: string; weekTotal: number; weekDone: number; monthTotal: number; monthDone: number };
export type GoalsPage = {
  today: string; weekKey: string; monthKey: string; nextWeekKey: string; nextMonthKey: string;
  prompt: "ASK" | "REMIND" | null;
  dueToday: GoalView[]; week: GoalView[]; nextWeek: GoalView[]; month: GoalView[]; nextMonth: GoalView[];
  lastYear: { weekKey: string; done: GoalView[] };
  team: TeamRow[]; canAssign: boolean;
};

export async function getGoalsPage(actor: Actor): Promise<GoalsPage | null> {
  if (!can(actor.role, "goals:own")) return null;
  const { institutionId, membershipId } = actor;
  const today = todayInDhaka();
  const wk = weekStart(today), mo = monthKey(today), nmo = nextMonthKey(today);
  const nwk = weekStart(new Date(Date.parse(`${weekEnd(today)}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10));
  const lastWk = sameWeekLastYear(today);
  const mine = (await Goal.find({ institutionId, membershipId, $or: [{ period: "WEEK", periodKey: { $in: [wk, nwk, lastWk] } }, { period: "MONTH", periodKey: { $in: [mo, nmo] } }] }).sort({ plannedDay: 1, createdAt: 1 }).lean()) as unknown as Row[];
  const pick = (period: string, key: string) => mine.filter((r) => r.period === period && r.periodKey === key).map(view);
  const week = pick("WEEK", wk);
  const canAssign = can(actor.role, "goals:assign");
  const team: TeamRow[] = [];
  if (canAssign) {
    const people = (await Membership.find({ institutionId, active: true, role: { $in: ["ADMIN", "PRINCIPAL", "VICE_PRINCIPAL", "ACADEMIC_COORDINATOR", "TEACHER", "ACCOUNTS"] } }, "role").lean()) as unknown as Array<{ _id: unknown; role: string }>;
    const below = people.filter((m) => canAssignTo(actor.role, m.role));
    const ids = below.map((m) => m._id);
    const [profiles, rows] = await Promise.all([
      Staff.find({ institutionId, membershipId: { $in: ids } }, "membershipId fullName").lean() as unknown as Promise<Array<{ membershipId: unknown; fullName: string }>>,
      Goal.find({ institutionId, membershipId: { $in: ids }, $or: [{ period: "WEEK", periodKey: wk }, { period: "MONTH", periodKey: mo }] }, "membershipId period status").lean() as unknown as Promise<Row[]>,
    ]);
    const nameOf = new Map(profiles.map((p) => [String(p.membershipId), p.fullName]));
    for (const m of below) {
      const own = rows.filter((r) => String(r.membershipId) === String(m._id));
      const c = (period: string, done?: boolean) => own.filter((r) => r.period === period && (done === undefined || (r.status === "DONE") === done)).length;
      team.push({ membershipId: String(m._id), name: nameOf.get(String(m._id)) ?? m.role.replace(/_/g, " ").toLowerCase(), role: m.role, weekTotal: c("WEEK"), weekDone: c("WEEK", true), monthTotal: c("MONTH"), monthDone: c("MONTH", true) });
    }
  }
  return {
    today, weekKey: wk, monthKey: mo, nextWeekKey: nwk, nextMonthKey: nmo,
    prompt: planPrompt({ today, hasWeekGoals: week.length > 0 }),
    dueToday: [...week, ...pick("MONTH", mo)].filter((g) => g.plannedDay === today),
    week, nextWeek: pick("WEEK", nwk), month: pick("MONTH", mo), nextMonth: pick("MONTH", nmo),
    lastYear: { weekKey: lastWk, done: pick("WEEK", lastWk).filter((g) => g.done) },
    team: team.sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name)), canAssign,
  };
}

/** For the dashboard tile: this week's counts and the prompt. */
export async function weekGoalSummary(actor: Actor): Promise<{ total: number; done: number; prompt: "ASK" | "REMIND" | null } | null> {
  if (!can(actor.role, "goals:own")) return null;
  const today = todayInDhaka();
  const rows = (await Goal.find({ institutionId: actor.institutionId, membershipId: actor.membershipId, period: "WEEK", periodKey: weekStart(today) }, "status").lean()) as unknown as Row[];
  return { total: rows.length, done: rows.filter((r) => r.status === "DONE").length, prompt: planPrompt({ today, hasWeekGoals: rows.length > 0 }) };
}
