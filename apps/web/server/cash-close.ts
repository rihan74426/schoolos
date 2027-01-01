import "server-only";
import type { ClientSession } from "mongoose";
import { can } from "@schoolos/core";
import { AuditEvent, CashClose, CashDayGuard, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { getCashBook } from "./cash-book";
import { isRealSchoolDate, todayInDhaka } from "./dates";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
class MovedOn extends Error {}
type CloseDoc = { date: string; netMinor: number; cashMinor: number; paymentCount: number };

export const CLOSED_DAY_ERROR = "This day's cash book is closed. Ask a leader to reopen it.";

/** True when the school closed the cash book for this day. Payment and reversal code asks this before writing. */
export async function isCashDayClosed(institutionId: unknown, date: string): Promise<boolean> {
  return Boolean(await CashClose.exists({ institutionId, date }));
}

/** Make sure the day's guard row exists. Outside any transaction, so two first payments racing to create it never abort each other. */
export async function ensureCashDayGuard(institutionId: unknown, date: string): Promise<void> {
  try {
    await CashDayGuard.updateOne({ institutionId, date }, { $setOnInsert: { writes: 0, closed: false } }, { upsert: true });
  } catch (e) {
    if ((e as { code?: number }).code !== 11000) throw e; // the other writer created it first: fine
  }
}

/**
 * Called inside the payment or reversal write, with its session. Counts the write on the day and returns false if the day is
 * closed, in which case the caller must write nothing. Because a close changes the same row, whichever commits second loses.
 */
export async function enterCashDay(institutionId: unknown, date: string, opts: { session?: ClientSession }): Promise<boolean> {
  const res = await CashDayGuard.updateOne({ institutionId, date, closed: { $ne: true } }, { $inc: { writes: 1 } }, opts);
  return res.modifiedCount === 1;
}

/** Closes one day: stores the totals computed here, never numbers from the browser. One close per day (unique index). */
export async function closeCashDay(actor: Actor, dateInput: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "fees:write")) return fail("You cannot close the cash book");
  if (typeof dateInput !== "string" || !isRealSchoolDate(dateInput)) return fail("Choose a valid date");
  if (dateInput > todayInDhaka()) return fail("Future dates are not allowed");
  const { institutionId } = actor;
  if (await isCashDayClosed(institutionId, dateInput)) return fail("This day is already closed");
  await ensureCashDayGuard(institutionId, dateInput);
  // Read the write counter BEFORE the totals: any payment that lands after this makes the claim below fail, never a silent drift.
  const seen = ((await CashDayGuard.findOne({ institutionId, date: dateInput }, "writes").lean()) as unknown as { writes?: number } | null)?.writes ?? 0;
  const book = await getCashBook(actor, dateInput);
  if (!book) return fail("You cannot close the cash book");
  if (book.truncated) return fail("Too many payments to close this day safely");
  const paymentCount = book.groups.reduce((n, g) => n + g.lines.length, 0);
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      const claimed = await CashDayGuard.updateOne({ institutionId, date: dateInput, closed: { $ne: true }, writes: seen }, { $set: { closed: true } }, opts);
      if (!claimed.modifiedCount) throw new MovedOn();
      await CashClose.create([{ institutionId, date: dateInput, netMinor: book.netMinor, cashMinor: book.cashMinor, paymentCount, closedByMembershipId: actor.membershipId }], opts);
      await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "CASH_DAY_CLOSED", entityType: "CashClose", entityId: dateInput, metadata: { date: dateInput, netMinor: book.netMinor, cashMinor: book.cashMinor, paymentCount } }], opts);
    });
  } catch (e) {
    if (e instanceof MovedOn) return fail("A payment was recorded while closing. Check the totals and close again.");
    if ((e as { code?: number }).code === 11000) return fail("This day is already closed");
    throw e;
  }
  return { ok: true };
}

/** Leaders only. Reopening needs a reason and keeps the closing totals in the audit row. */
export async function reopenCashDay(actor: Actor, input: unknown): Promise<Fail | { ok: true }> {
  if (!can(actor.role, "fees:reverse")) return fail("Only leaders can reopen a closed day");
  const raw = (input ?? {}) as { date?: unknown; reason?: unknown };
  const date = typeof raw.date === "string" ? raw.date : "";
  const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
  if (reason.length < 10) return fail("Give a reason of at least 10 characters");
  if (reason.length > 200) return fail("Keep the reason under 200 characters");
  if (!isRealSchoolDate(date)) return fail("Choose a valid date");
  const p = { data: { date, reason } };
  const { institutionId } = actor;
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
    const opts = txn ? { session: txn } : {};
    const gone = (await CashClose.findOneAndDelete({ institutionId, date: p.data.date }, opts).lean()) as unknown as CloseDoc | null;
    if (!gone) return fail("This day is not closed");
    await CashDayGuard.updateOne({ institutionId, date: p.data.date }, { $set: { closed: false } }, opts);
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "CASH_DAY_REOPENED", entityType: "CashClose", entityId: gone.date, metadata: { date: gone.date, reason: p.data.reason, was: { netMinor: gone.netMinor, cashMinor: gone.cashMinor, paymentCount: gone.paymentCount } } }], opts);
    return { ok: true };
  });
}
