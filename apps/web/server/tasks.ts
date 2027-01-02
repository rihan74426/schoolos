import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { TASK_FILTERS, TASK_OFFER_DAYS, availabilityInputSchema, can, effectiveAvailability, isOverdue, taskInputSchema, taskReasonSchema } from "@schoolos/core";
import { AuditEvent, Membership, Staff, StaffAvailability, Task, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { isRealSchoolDate, todayInDhaka } from "./dates";
import { addNotice, insertNotice } from "./inapp";
import { waitingDays } from "@/lib/task-wait";

type Fail = { ok: false; error: string };
type Ok<T = object> = { ok: true } & T;
const fail = (error: string): Fail => ({ ok: false, error });
const NOT_FOUND = fail("Task not found.");
const isId = (v: unknown) => mongoose.isObjectIdOrHexString(v);
const canManage = (a: Actor) => can(a.role, "tasks:manage");
const canWork = (a: Actor) => can(a.role, "tasks:work");

export type TaskView = {
  id: string; title: string; description: string; category: string; priority: string;
  dueDay: string | null; dueTime: string | null; status: string; overdue: boolean;
  assigneeMembershipId: string | null; offerMembershipId: string | null; offerExpired: boolean;
  createdByMembershipId: string; waitingDays: number | null;
};

type Lean = {
  _id: unknown; title: string; description?: string; category?: string; priority: string; dueDay?: string; dueTime?: string;
  status: string; createdByMembershipId: unknown; assigneeMembershipId?: unknown;
  offer?: { membershipId?: unknown; offeredAt?: Date; expiresAt?: Date }; createdAt?: Date;
};

function view(t: Lean, today: string): TaskView {
  const offerId = t.offer?.membershipId ? String(t.offer.membershipId) : null;
  return {
    id: String(t._id), title: t.title, description: t.description ?? "", category: t.category ?? "", priority: t.priority,
    dueDay: t.dueDay ?? null, dueTime: t.dueTime ?? null, status: t.status, overdue: isOverdue(t, today),
    assigneeMembershipId: t.assigneeMembershipId ? String(t.assigneeMembershipId) : null,
    offerMembershipId: offerId, offerExpired: Boolean(offerId && t.offer?.expiresAt && t.offer.expiresAt <= new Date()),
    createdByMembershipId: String(t.createdByMembershipId),
    waitingDays: waitingDays(t.status, t.offer?.offeredAt, t.createdAt, new Date()),
  };
}

/** Writes the change and its audit event together. `event` is also appended to the task's own history. */
async function audit(txn: ClientSession | null, actor: Actor, action: string, taskId: unknown, metadata: Record<string, unknown> = {}) {
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action, entityType: "Task", entityId: String(taskId), metadata }], txn ? { session: txn } : {});
}

export async function createTask(actor: Actor, input: unknown): Promise<Fail | Ok<{ id: string }>> {
  if (!canManage(actor)) return fail("You cannot create tasks.");
  const parsed = taskInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid task");
  const now = new Date();
  return withOptionalTransaction(async (txn: ClientSession | null) => {
    const [task] = await Task.create([{ ...parsed.data, institutionId: actor.institutionId, createdByMembershipId: actor.membershipId, status: "UNASSIGNED", events: [{ type: "CREATED", byMembershipId: actor.membershipId, at: now }] }], txn ? { session: txn } : {});
    await audit(txn, actor, "TASK_CREATED", task._id, { title: parsed.data.title, priority: parsed.data.priority, dueDay: parsed.data.dueDay ?? null });
    return { ok: true as const, id: String(task._id) };
  });
}

/** Admins see every task of the school. Staff see only work addressed to them: their offers and their accepted tasks. */
export async function listTasks(actor: Actor, filter: string = "all"): Promise<TaskView[]> {
  if (!canManage(actor) && !canWork(actor)) return [];
  const today = todayInDhaka();
  const f = (TASK_FILTERS as string[]).includes(filter) ? filter : "all";
  const scope: Record<string, unknown> = { institutionId: actor.institutionId };
  if (!canManage(actor)) scope.$or = [{ assigneeMembershipId: actor.membershipId }, { "offer.membershipId": actor.membershipId, status: "AWAITING" }];
  const open = { $nin: ["COMPLETED", "CANCELLED"] };
  const byFilter: Record<string, Record<string, unknown>> = {
    today: { dueDay: today, status: open },
    upcoming: { dueDay: { $gt: today }, status: open },
    overdue: { dueDay: { $lt: today }, status: open },
    unassigned: { status: "UNASSIGNED" },
    awaiting: { status: "AWAITING" },
    inprogress: { status: "IN_PROGRESS" },
    completed: { status: "COMPLETED" },
    all: {},
  };
  const rows = (await Task.find({ ...scope, ...byFilter[f] }).sort({ dueDay: 1, createdAt: -1 }).limit(200).lean()) as unknown as Lean[];
  return rows.map((t) => view(t, today));
}

/** The signed-in staff member's own queue: open offers to answer, and accepted work. */
export async function myTasks(actor: Actor): Promise<{ offers: TaskView[]; mine: TaskView[] }> {
  if (!canWork(actor)) return { offers: [], mine: [] };
  const today = todayInDhaka();
  const rows = (await Task.find({
    institutionId: actor.institutionId,
    $or: [{ assigneeMembershipId: actor.membershipId, status: { $in: ["ACCEPTED", "IN_PROGRESS", "COMPLETED"] } }, { "offer.membershipId": actor.membershipId, status: "AWAITING" }],
  }).sort({ dueDay: 1 }).limit(200).lean()) as unknown as Lean[];
  const views = rows.map((t) => view(t, today));
  return { offers: views.filter((t) => t.status === "AWAITING" && !t.offerExpired), mine: views.filter((t) => t.status !== "AWAITING") };
}

export async function pendingOfferCount(actor: Actor): Promise<number> {
  if (!canWork(actor)) return 0;
  return Task.countDocuments({ institutionId: actor.institutionId, status: "AWAITING", "offer.membershipId": actor.membershipId, "offer.expiresAt": { $gt: new Date() } });
}

const STALE_DAYS = 2;

/**
 * What leadership should chase: tasks nobody owns, invitations nobody answered (expired, or older than two days),
 * and open work past its due day. Counts only; they never leave the school.
 */
export async function followUpCounts(actor: Actor): Promise<{ unassigned: number; unanswered: number; overdue: number }> {
  if (!canManage(actor)) return { unassigned: 0, unanswered: 0, overdue: 0 };
  const { institutionId } = actor;
  const now = new Date();
  const [unassigned, unanswered, overdue] = await Promise.all([
    Task.countDocuments({ institutionId, status: "UNASSIGNED" }),
    Task.countDocuments({ institutionId, status: "AWAITING", $or: [{ "offer.expiresAt": { $lte: now } }, { "offer.offeredAt": { $lte: new Date(now.getTime() - STALE_DAYS * 86_400_000) } }] }),
    Task.countDocuments({ institutionId, status: { $in: ["UNASSIGNED", "AWAITING", "ACCEPTED", "IN_PROGRESS"] }, dueDay: { $lt: todayInDhaka() } }),
  ]);
  return { unassigned, unanswered, overdue };
}

/** The signed-in person's own accepted work that is due today or already late. */
export async function myDueCount(actor: Actor): Promise<number> {
  if (!canWork(actor)) return 0;
  return Task.countDocuments({ institutionId: actor.institutionId, assigneeMembershipId: actor.membershipId, status: { $in: ["ACCEPTED", "IN_PROGRESS"] }, dueDay: { $lte: todayInDhaka() } });
}

export type Availability = { state: "NOT_SET" | "AVAILABLE" | "LIMITED" | "AWAY"; until: string | null; note: string };
export type StaffView = { membershipId: string; role: string; name: string | null; designation: string | null; availability: Availability; workload: { open: number; offers: number } };

type AvailRow = { membershipId: unknown; state: string; until?: string; note?: string };

/**
 * Staff directory for assigning, with what each person declared and how much they already carry: accepted open tasks and
 * offers waiting for an answer. Being signed in is never used as a sign of being free.
 */
export async function listStaff(actor: Actor): Promise<StaffView[]> {
  if (!canManage(actor)) return [];
  const { institutionId } = actor;
  const today = todayInDhaka();
  const members = (await Membership.find({ institutionId, active: true, role: { $in: ["OWNER", "ADMIN", "PRINCIPAL", "VICE_PRINCIPAL", "ACADEMIC_COORDINATOR", "TEACHER", "ACCOUNTS"] } }).lean()) as unknown as Array<{ _id: unknown; role: string }>;
  const ids = members.map((m) => m._id);
  const scope = new mongoose.Types.ObjectId(String(institutionId));
  const [profiles, avail, open, offers] = await Promise.all([
    Staff.find({ institutionId, membershipId: { $in: ids } }).lean() as unknown as Promise<Array<{ membershipId: unknown; fullName: string; designation?: string }>>,
    StaffAvailability.find({ institutionId, membershipId: { $in: ids } }).lean() as unknown as Promise<AvailRow[]>,
    Task.aggregate([{ $match: { institutionId: scope, status: { $in: ["ACCEPTED", "IN_PROGRESS"] }, assigneeMembershipId: { $in: ids } } }, { $group: { _id: "$assigneeMembershipId", n: { $sum: 1 } } }]) as Promise<Array<{ _id: unknown; n: number }>>,
    Task.aggregate([{ $match: { institutionId: scope, status: "AWAITING", "offer.membershipId": { $in: ids }, "offer.expiresAt": { $gt: new Date() } } }, { $group: { _id: "$offer.membershipId", n: { $sum: 1 } } }]) as Promise<Array<{ _id: unknown; n: number }>>,
  ]);
  const byId = new Map(profiles.map((p) => [String(p.membershipId), p]));
  const av = new Map(avail.map((r) => [String(r.membershipId), r]));
  const openN = new Map(open.map((r) => [String(r._id), r.n]));
  const offerN = new Map(offers.map((r) => [String(r._id), r.n]));
  return members.map((m) => {
    const k = String(m._id);
    return {
      membershipId: k, role: m.role, name: byId.get(k)?.fullName ?? null, designation: byId.get(k)?.designation ?? null,
      availability: effectiveAvailability(av.get(k) ?? null, today) as Availability,
      workload: { open: openN.get(k) ?? 0, offers: offerN.get(k) ?? 0 },
    };
  });
}

/** The signed-in person's own declaration (what they see in the form). */
export async function getMyAvailability(actor: Actor): Promise<Availability> {
  if (!canWork(actor)) return { state: "NOT_SET", until: null, note: "" };
  const row = (await StaffAvailability.findOne({ institutionId: actor.institutionId, membershipId: actor.membershipId }).lean()) as unknown as AvailRow | null;
  return effectiveAvailability(row, todayInDhaka()) as Availability;
}

/** Each person sets only their own. Upsert on the membership, so repeating or racing is harmless; audited with before and after. */
export async function setMyAvailability(actor: Actor, input: unknown): Promise<Fail | Ok> {
  if (!canWork(actor)) return fail("You cannot set availability.");
  const p = availabilityInputSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form.");
  const { institutionId, membershipId } = actor;
  if (p.data.until && (!isRealSchoolDate(p.data.until) || p.data.until < todayInDhaka())) return fail("Choose today or a later date.");
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const before = (await StaffAvailability.findOneAndUpdate(
      { institutionId, membershipId },
      { $set: { state: p.data.state, note: p.data.note, ...(p.data.until ? { until: p.data.until } : {}) }, ...(p.data.until ? {} : { $unset: { until: 1 } }), $inc: { version: 1 } },
      { upsert: true, new: false, setDefaultsOnInsert: true, ...opts },
    ).lean()) as unknown as AvailRow | null;
    await AuditEvent.create([{ institutionId, actorMembershipId: membershipId, action: "STAFF_AVAILABILITY_SET", entityType: "Membership", entityId: String(membershipId), metadata: { before: before ? { state: before.state, until: before.until ?? null } : null, after: { state: p.data.state, until: p.data.until || null } } }], opts);
  });
  return { ok: true };
}

/** Send or replace an invitation. Never sets the accepted assignee. Replacing a pending offer withdraws the old one in the same write. */
export async function inviteStaff(actor: Actor, taskId: unknown, membershipId: unknown): Promise<Fail | Ok> {
  if (!canManage(actor)) return NOT_FOUND;
  if (!isId(taskId)) return NOT_FOUND;
  if (!isId(membershipId)) return fail("Choose a staff member.");
  const target = (await Membership.findOne({ _id: membershipId, institutionId: actor.institutionId, active: true }).lean()) as unknown as { _id: unknown; role: string } | null;
  if (!target || !can(target.role, "tasks:work")) return fail("That person cannot receive tasks.");
  const task = (await Task.findOne({ _id: taskId, institutionId: actor.institutionId }).lean()) as unknown as (Lean & { version: number }) | null;
  if (!task) return NOT_FOUND;
  if (task.status !== "UNASSIGNED" && task.status !== "AWAITING") return fail("Release or finish this task before inviting someone else.");
  const now = new Date();
  const events: Array<Record<string, unknown>> = [];
  if (task.status === "AWAITING" && task.offer?.membershipId) events.push({ type: "WITHDRAWN", byMembershipId: actor.membershipId, targetMembershipId: task.offer.membershipId, at: now });
  events.push({ type: "INVITED", byMembershipId: actor.membershipId, targetMembershipId: target._id, at: now });
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok> => {
    const opts = txn ? { session: txn } : {};
    const hit = await Task.findOneAndUpdate(
      { _id: taskId, institutionId: actor.institutionId, status: task.status, version: task.version },
      { $set: { status: "AWAITING", offer: { membershipId: target._id, offeredAt: now, expiresAt: new Date(now.getTime() + TASK_OFFER_DAYS * 86_400_000) } }, $inc: { version: 1 }, $push: { events: { $each: events } } },
      { new: true, ...opts },
    );
    if (!hit) return fail("This task just changed. Reload and try again.");
    await audit(txn, actor, "TASK_INVITED", taskId, { to: String(target._id), replaced: task.offer?.membershipId ? String(task.offer.membershipId) : null });
    if (task.offer?.membershipId && String(task.offer.membershipId) !== String(target._id)) await addNotice(txn, actor, task.offer.membershipId, "TASK_WITHDRAWN", taskId, task.title);
    await addNotice(txn, actor, target._id, "TASK_INVITED", taskId, task.title);
    return { ok: true };
  });
}

export async function withdrawOffer(actor: Actor, taskId: unknown): Promise<Fail | Ok> {
  if (!canManage(actor) || !isId(taskId)) return NOT_FOUND;
  const now = new Date();
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok> => {
    const opts = txn ? { session: txn } : {};
    const before = (await Task.findOneAndUpdate(
      { _id: taskId, institutionId: actor.institutionId, status: "AWAITING" },
      { $set: { status: "UNASSIGNED" }, $unset: { offer: 1 }, $inc: { version: 1 }, $push: { events: { type: "WITHDRAWN", byMembershipId: actor.membershipId, at: now } } },
      { new: false, ...opts },
    ).lean()) as unknown as Lean | null;
    if (!before) return fail("There is no pending invitation to withdraw.");
    await audit(txn, actor, "TASK_OFFER_WITHDRAWN", taskId, { from: before.offer?.membershipId ? String(before.offer.membershipId) : null });
    await addNotice(txn, actor, before.offer?.membershipId, "TASK_WITHDRAWN", taskId, before.title);
    return { ok: true };
  });
}

/** One atomic conditional update: of two people accepting at once, only one write matches. */
export async function acceptOffer(actor: Actor, taskId: unknown): Promise<Fail | Ok> {
  if (!canWork(actor) || !isId(taskId)) return NOT_FOUND;
  const now = new Date();
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok> => {
    const opts = txn ? { session: txn } : {};
    const hit = await Task.findOneAndUpdate(
      { _id: taskId, institutionId: actor.institutionId, status: "AWAITING", "offer.membershipId": actor.membershipId, "offer.expiresAt": { $gt: now } },
      { $set: { status: "ACCEPTED", assigneeMembershipId: actor.membershipId, acceptedAt: now }, $unset: { offer: 1 }, $inc: { version: 1 }, $push: { events: { type: "ACCEPTED", byMembershipId: actor.membershipId, at: now } } },
      { new: true, ...opts },
    );
    if (hit) {
      await audit(txn, actor, "TASK_ACCEPTED", taskId);
      await addNotice(txn, actor, hit.createdByMembershipId, "TASK_ACCEPTED", taskId, hit.title);
      return { ok: true };
    }
    // Say why, without revealing tasks addressed to other people.
    const t = (await Task.findOne({ _id: taskId, institutionId: actor.institutionId }).lean()) as unknown as Lean | null;
    if (t?.assigneeMembershipId && String(t.assigneeMembershipId) !== String(actor.membershipId)) return fail("Someone else already accepted this task.");
    if (t && t.status === "AWAITING" && String(t.offer?.membershipId) === String(actor.membershipId)) return fail("This invitation has expired. Ask for a new one.");
    return NOT_FOUND;
  });
}

export async function declineOffer(actor: Actor, taskId: unknown, reasonInput?: unknown): Promise<Fail | Ok> {
  if (!canWork(actor) || !isId(taskId)) return NOT_FOUND;
  const reason = taskReasonSchema.safeParse(reasonInput ?? "");
  if (!reason.success) return fail("Keep the reason under 200 characters.");
  const now = new Date();
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok> => {
    const opts = txn ? { session: txn } : {};
    const hit = await Task.findOneAndUpdate(
      { _id: taskId, institutionId: actor.institutionId, status: "AWAITING", "offer.membershipId": actor.membershipId },
      { $set: { status: "UNASSIGNED" }, $unset: { offer: 1 }, $inc: { version: 1 }, $push: { events: { type: "DECLINED", byMembershipId: actor.membershipId, reason: reason.data, at: now } } },
      { new: true, ...opts },
    );
    if (!hit) return NOT_FOUND;
    await audit(txn, actor, "TASK_DECLINED", taskId, { hasReason: Boolean(reason.data) });
    await addNotice(txn, actor, hit.createdByMembershipId, "TASK_DECLINED", taskId, hit.title);
    return { ok: true };
  });
}

/** Admin takes an accepted task back to the pool (the person is unavailable, say). Reason is kept in the history. */
export async function releaseTask(actor: Actor, taskId: unknown, reasonInput?: unknown): Promise<Fail | Ok> {
  if (!canManage(actor) || !isId(taskId)) return NOT_FOUND;
  const reason = taskReasonSchema.safeParse(reasonInput ?? "");
  if (!reason.success) return fail("Keep the reason under 200 characters.");
  const now = new Date();
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok> => {
    const opts = txn ? { session: txn } : {};
    const before = (await Task.findOneAndUpdate(
      { _id: taskId, institutionId: actor.institutionId, status: { $in: ["ACCEPTED", "IN_PROGRESS"] } },
      { $set: { status: "UNASSIGNED" }, $unset: { assigneeMembershipId: 1, acceptedAt: 1 }, $inc: { version: 1 }, $push: { events: { type: "RELEASED", byMembershipId: actor.membershipId, reason: reason.data, at: now } } },
      { new: false, ...opts },
    ).lean()) as unknown as Lean | null;
    if (!before) return fail("Only an accepted task can be released.");
    await audit(txn, actor, "TASK_RELEASED", taskId, { from: before.assigneeMembershipId ? String(before.assigneeMembershipId) : null, reason: reason.data });
    await addNotice(txn, actor, before.assigneeMembershipId, "TASK_RELEASED", taskId, before.title);
    return { ok: true };
  });
}

type Move = "START" | "COMPLETE" | "CANCEL";
const MOVES: Record<Move, { from: string[]; to: string; event: string; action: string; manageOnly?: boolean }> = {
  START: { from: ["ACCEPTED"], to: "IN_PROGRESS", event: "STARTED", action: "TASK_STARTED" },
  COMPLETE: { from: ["ACCEPTED", "IN_PROGRESS"], to: "COMPLETED", event: "COMPLETED", action: "TASK_COMPLETED" },
  CANCEL: { from: ["UNASSIGNED", "AWAITING", "ACCEPTED", "IN_PROGRESS"], to: "CANCELLED", event: "CANCELLED", action: "TASK_CANCELLED", manageOnly: true },
};

/** Status changes. The accepted assignee may start or complete; admins may also complete or cancel. Guarded by status in the filter. */
export async function moveTask(actor: Actor, taskId: unknown, move: Move): Promise<Fail | Ok> {
  const rule = MOVES[move];
  if (!rule || !isId(taskId)) return NOT_FOUND;
  const manager = canManage(actor);
  if (!manager && (!canWork(actor) || rule.manageOnly)) return NOT_FOUND;
  const now = new Date();
  const filter: Record<string, unknown> = { _id: taskId, institutionId: actor.institutionId, status: { $in: rule.from } };
  if (!manager || move === "START") filter.assigneeMembershipId = actor.membershipId;
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok> => {
    const opts = txn ? { session: txn } : {};
    const set: Record<string, unknown> = { status: rule.to };
    if (move === "COMPLETE") set.completedAt = now;
    const hit = await Task.findOneAndUpdate(filter, { $set: set, ...(move === "CANCEL" ? { $unset: { offer: 1 } } : {}), $inc: { version: 1 }, $push: { events: { type: rule.event, byMembershipId: actor.membershipId, at: now } } }, { new: move !== "CANCEL", ...opts });
    if (!hit) return fail("This task cannot move that way right now.");
    await audit(txn, actor, rule.action, taskId);
    if (move === "COMPLETE") await addNotice(txn, actor, hit.createdByMembershipId, "TASK_COMPLETED", taskId, hit.title);
    // A cancelled task is read before the change, so the assignee and any open offer are still on it.
    if (move === "CANCEL") {
      const people = new Set([hit.assigneeMembershipId, hit.offer?.membershipId].filter(Boolean).map(String));
      for (const p of people) await addNotice(txn, actor, p, "TASK_CANCELLED", taskId, hit.title);
    }
    return { ok: true };
  });
}

/**
 * Daily job for one school: tell each assignee once per school day about work that is due today or overdue.
 * The Task row is claimed first (guarded on dueRemindedOn), so a re-run or a second runner sends nothing twice.
 */
export async function remindDueTasks(institutionId: unknown, today: string = todayInDhaka(), limit = 500): Promise<{ reminded: number }> {
  const open = { institutionId, status: { $in: ["ACCEPTED", "IN_PROGRESS"] }, dueDay: { $lte: today }, assigneeMembershipId: { $exists: true } };
  const due = (await Task.find({ ...open, dueRemindedOn: { $ne: today } }, "title assigneeMembershipId status").limit(limit).lean()) as unknown as Array<{ _id: unknown; title: string; assigneeMembershipId: unknown; status: string }>;
  let reminded = 0;
  for (const task of due) {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const claim = await Task.updateOne({ _id: task._id, institutionId, status: task.status, assigneeMembershipId: task.assigneeMembershipId, dueRemindedOn: { $ne: today } }, { $set: { dueRemindedOn: today } }, txn ? { session: txn } : {});
      if (claim.modifiedCount !== 1) return;
      await insertNotice(txn, institutionId, task.assigneeMembershipId, "TASK_DUE", task._id, task.title);
      reminded += 1;
    });
  }
  return { reminded };
}
