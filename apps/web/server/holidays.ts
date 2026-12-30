import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { can, closedReason, holidayInputSchema, isHoliday } from "@schoolos/core";
import { AuditEvent, SchoolHoliday, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { getInstitutionPolicy } from "./policy";
import { todayInDhaka } from "./dates";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const isId = (v: unknown) => mongoose.isObjectIdOrHexString(v);
type HolidayDoc = { _id: unknown; title: string; from: string; to: string };
export type HolidayRange = { from: string; to: string };

/** Every dated holiday of a school, as plain ranges. Other services (hifz rotation) use this; it takes no actor because it exposes no private data. */
export async function listHolidayRanges(institutionId: unknown): Promise<HolidayRange[]> {
  const rows = (await SchoolHoliday.find({ institutionId }, "from to").limit(2000).lean()) as unknown as HolidayDoc[];
  return rows.map((r) => ({ from: r.from, to: r.to }));
}

/** Why a school day is closed (weekly rule or a dated holiday), or null when it is open. Informational: nothing is blocked. */
export async function getDayStatus(institutionId: unknown, date: string): Promise<{ kind: "HOLIDAY" | "WEEKEND"; title: string } | null> {
  const [policy, hit] = await Promise.all([
    getInstitutionPolicy(institutionId),
    SchoolHoliday.findOne({ institutionId, from: { $lte: date }, to: { $gte: date } }, "title from to").lean() as unknown as Promise<HolidayDoc | null>,
  ]);
  const weekendDays = (policy?.policy as { calendar?: { weekendDays?: number[] } } | undefined)?.calendar?.weekendDays ?? [];
  return closedReason(date, weekendDays, hit ? [hit] : []) as { kind: "HOLIDAY" | "WEEKEND"; title: string } | null;
}

export type CalendarPage = {
  today: string;
  weekendDays: number[];
  todayClosed: boolean;
  holidays: Array<{ id: string; title: string; from: string; to: string; days: number; past: boolean }>;
  canSet: boolean;
};

const spanDays = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;

/** Holidays that end today or later, then the ones already over this year. Null without `calendar:read`. */
export async function getCalendarPage(actor: Actor): Promise<CalendarPage | null> {
  if (!can(actor.role, "calendar:read")) return null;
  const { institutionId } = actor;
  const today = todayInDhaka();
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const [rows, policy] = await Promise.all([
    SchoolHoliday.find({ institutionId, to: { $gte: yearStart } }).sort({ from: 1 }).limit(500).lean() as unknown as Promise<HolidayDoc[]>,
    getInstitutionPolicy(institutionId),
  ]);
  const weekendDays = ((policy?.policy as { calendar?: { weekendDays?: number[] } } | undefined)?.calendar?.weekendDays ?? []).slice();
  return {
    today,
    weekendDays,
    todayClosed: isHoliday(today, rows),
    holidays: rows.map((r) => ({ id: String(r._id), title: r.title, from: r.from, to: r.to, days: spanDays(r.from, r.to), past: r.to < today })),
    canSet: can(actor.role, "calendar:set"),
  };
}

export async function addHoliday(actor: Actor, input: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "calendar:set")) return fail("Only the owner, admin and principal manage the holidays.");
  const p = holidayInputSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the holiday.");
  const { institutionId } = actor;
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      const [h] = await SchoolHoliday.create([{ ...p.data, institutionId, createdByMembershipId: actor.membershipId }], opts);
      await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "HOLIDAY_ADDED", entityType: "SchoolHoliday", entityId: String(h._id), metadata: { title: p.data.title, from: p.data.from, to: p.data.to } }], opts);
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return fail("This holiday is already in the list.");
    throw e;
  }
  return { ok: true };
}

export async function removeHoliday(actor: Actor, id: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "calendar:set")) return fail("Only the owner, admin and principal manage the holidays.");
  if (!isId(id)) return fail("Holiday not found");
  const { institutionId } = actor;
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
    const opts = txn ? { session: txn } : {};
    const gone = (await SchoolHoliday.findOneAndDelete({ _id: id, institutionId }, opts).lean()) as unknown as HolidayDoc | null;
    if (!gone) return fail("Holiday not found");
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "HOLIDAY_REMOVED", entityType: "SchoolHoliday", entityId: String(gone._id), metadata: { title: gone.title, from: gone.from, to: gone.to } }], opts);
    return { ok: true };
  });
}
