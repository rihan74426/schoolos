import "server-only";
import { Types, isObjectIdOrHexString } from "mongoose";
import type { ClientSession } from "mongoose";
import {
  adjustmentInputSchema, feePlanInputSchema, formatMinor, invoiceGenerationSchema, invoiceSummary, minorToDecimal, overdueCutoff, paymentInputSchema, remainingDiscountMinor, reversalInputSchema, toCsv, voidInvoiceSchema,
} from "@schoolos/core";
import { AcademicYear, AuditEvent, Counter, FeePlan, GradeLevel, Invoice, Payment, Section, Student, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { todayInDhaka } from "./dates";
import { CLOSED_DAY_ERROR, ensureCashDayGuard, enterCashDay, isCashDayClosed } from "./cash-close";
import { loadFeeCalendar } from "./fee-calendar";
import { getInstitutionPolicy } from "./policy";

type Fail = { ok: false; error: string };
type FeeRules = { currency: string; lateFee: Parameters<typeof invoiceSummary>[1]; scholarshipCapPercent: number };
const MAX_STUDENTS_PER_RUN = 2000;

async function feeRules(institutionId: unknown): Promise<FeeRules | null> {
  const doc = await getInstitutionPolicy(institutionId);
  return ((doc?.policy as { fees?: FeeRules } | undefined)?.fees as FeeRules) ?? null;
}

/** Reserve `n` consecutive numbers; returns the first. Gaps are fine, duplicates are not. */
async function reserveSeq(institutionId: unknown, key: string, n: number, session?: ClientSession | null) {
  const opts = session ? { session } : {};
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const doc = (await Counter.findOneAndUpdate({ institutionId, key }, { $inc: { seq: n } }, { upsert: true, new: true, ...opts }).lean()) as unknown as { seq: number };
      return doc.seq - n + 1;
    } catch (error) {
      if ((error as { code?: number }).code !== 11000 || attempt === 2) throw error; // first-ever upsert race
    }
  }
  throw new Error("unreachable");
}
const pad = (prefix: string, n: number) => `${prefix}-${String(n).padStart(6, "0")}`;
const idOk = (v: string) => isObjectIdOrHexString(v);
const isDup = (e: unknown) => (e as { code?: number }).code === 11000;
class Stale extends Error {}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type InvoiceDoc = {
  _id: unknown; invoiceNumber: string; studentId: unknown; planId: unknown; period: string; subtotalMinor: number; discountMinor: number; lateRemitMinor: number;
  paidMinor: number; dueDate: string; status: "OPEN" | "PAID" | "VOID"; settledOn?: string; lateFeeFrozenMinor?: number; voidReason?: string;
  lines: Array<{ title: string; amountMinor: number }>; adjustments: Array<{ kind: string; amountMinor: number; reason: string; at: Date }>;
};
type PaymentDoc = {
  _id: unknown; invoiceId: unknown; studentId: unknown; kind?: "PAYMENT" | "REVERSAL"; amountMinor: number; method: string; reference: string; paidOn: string; receiptNumber: string; reason?: string;
};

// ---------- plans ----------

export async function createFeePlan(input: unknown, actor: Actor): Promise<Fail | { ok: true; id: string }> {
  const parsed = feePlanInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid fee plan" };
  const { institutionId } = actor;
  const { academicYearId, gradeLevelId, name, lines } = parsed.data;
  if (!(await AcademicYear.exists({ _id: academicYearId, institutionId }))) return { ok: false, error: "Academic year not found" };
  if (gradeLevelId && !(await GradeLevel.exists({ _id: gradeLevelId, institutionId }))) return { ok: false, error: "Class not found" };
  try {
    const id = await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      const [plan] = await FeePlan.create([{ institutionId, name, academicYearId, ...(gradeLevelId ? { gradeLevelId } : {}), lines, createdByMembershipId: actor.membershipId }], opts);
      await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "FEE_PLAN_CREATED", entityType: "FeePlan", entityId: String(plan._id), metadata: { name, lines } }], opts);
      return String(plan._id);
    });
    return { ok: true, id };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return { ok: false, error: "A plan with this name already exists for that year" };
    throw error;
  }
}

export async function listFeePlans(actor: Actor) {
  const { institutionId } = actor;
  const [plans, years, levels] = await Promise.all([
    FeePlan.find({ institutionId, status: "ACTIVE" }).sort({ createdAt: -1 }).lean() as unknown as Promise<Array<{ _id: unknown; name: string; academicYearId: unknown; gradeLevelId?: unknown; lines: Array<{ title: string; amountMinor: number }> }>>,
    AcademicYear.find({ institutionId }).lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
    GradeLevel.find({ institutionId }).lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
  ]);
  const y = new Map(years.map((r) => [String(r._id), r.name]));
  const g = new Map(levels.map((r) => [String(r._id), r.name]));
  return {
    years: years.map((r) => ({ id: String(r._id), name: r.name })),
    levels: levels.map((r) => ({ id: String(r._id), name: r.name })),
    plans: plans.map((p) => ({
      id: String(p._id), name: p.name, year: y.get(String(p.academicYearId)) ?? "—", level: p.gradeLevelId ? g.get(String(p.gradeLevelId)) ?? "—" : "All classes",
      lines: p.lines, totalMinor: p.lines.reduce((s, l) => s + l.amountMinor, 0),
    })),
  };
}

// ---------- invoices ----------

/** One invoice per active student of the plan's class for a period. Re-running never duplicates. */
export async function generateInvoices(input: unknown, actor: Actor): Promise<Fail | { ok: true; created: number; skipped: number }> {
  const parsed = invoiceGenerationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  const { institutionId } = actor;
  const { planId, period, dueDate } = parsed.data;
  const plan = (await FeePlan.findOne({ _id: planId, institutionId, status: "ACTIVE" }).lean()) as unknown as
    | { _id: unknown; academicYearId: unknown; gradeLevelId?: unknown; lines: Array<{ title: string; amountMinor: number }> } | null;
  if (!plan) return { ok: false, error: "Fee plan not found" };

  // Only students currently placed in a section of the plan's academic year (and class, if the plan has one).
  const sectionIds = await Section.find({ institutionId, academicYearId: plan.academicYearId, ...(plan.gradeLevelId ? { gradeLevelId: plan.gradeLevelId } : {}) }).distinct("_id");
  const studentFilter = { institutionId, status: "ACTIVE", sectionId: { $in: sectionIds } };
  const students = (await Student.find(studentFilter).select("_id").limit(MAX_STUDENTS_PER_RUN + 1).lean()) as unknown as Array<{ _id: unknown }>;
  if (students.length > MAX_STUDENTS_PER_RUN) return { ok: false, error: `Too many students for one run (max ${MAX_STUDENTS_PER_RUN}). Use a class-specific plan.` };
  if (!students.length) return { ok: false, error: "No active students match this plan" };

  const existing = new Set(((await Invoice.find({ institutionId, planId, period }).select("studentId").lean()) as unknown as Array<{ studentId: unknown }>).map((i) => String(i.studentId)));
  const fresh = students.filter((s) => !existing.has(String(s._id)));
  if (!fresh.length) return { ok: true, created: 0, skipped: students.length };

  const subtotalMinor = plan.lines.reduce((s, l) => s + l.amountMinor, 0);
  let created: number;
  try {
    created = await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const first = await reserveSeq(institutionId, "invoice", fresh.length, txn);
    const docs = fresh.map((s, i) => ({
      institutionId, invoiceNumber: pad("INV", first + i), studentId: s._id, planId, period, lines: plan.lines, subtotalMinor, dueDate, createdByMembershipId: actor.membershipId,
    }));
    let inserted = docs.length;
    try {
      await Invoice.insertMany(docs, { ordered: false, ...opts });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000 || txn) throw error; // concurrent run won some rows
      inserted = (await Invoice.countDocuments({ institutionId, planId, period })) - existing.size;
    }
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "INVOICES_GENERATED", entityType: "FeePlan", entityId: String(planId), metadata: { period, dueDate, created: inserted, skipped: students.length - fresh.length } }], opts);
    return inserted;
    });
  } catch (error) {
    if (isDup(error)) return { ok: false, error: "Another invoice run for this plan and month was in progress. Try again." };
    throw error;
  }
  return { ok: true, created, skipped: students.length - created };
}

function settleFields(balanceAfter: number, lateFeeMinor: number, asOf: string) {
  return balanceAfter === 0 ? { status: "PAID", settledOn: asOf, lateFeeFrozenMinor: lateFeeMinor } : {};
}

export async function recordPayment(input: unknown, actor: Actor): Promise<Fail | { ok: true; paymentId: string; receiptNumber: string; settled: boolean }> {
  const parsed = paymentInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid payment" };
  const { institutionId } = actor;
  const { invoiceId, amountMinor, method, reference, paidOn } = parsed.data;
  if (paidOn > todayInDhaka()) return { ok: false, error: "Payment date cannot be in the future" };
  if (await isCashDayClosed(institutionId, paidOn)) return { ok: false, error: CLOSED_DAY_ERROR };
  const rules = await feeRules(institutionId);
  const cal = await loadFeeCalendar(institutionId);
  if (!rules) return { ok: false, error: "Fee rules are not set up" };

  const inv = (await Invoice.findOne({ _id: invoiceId, institutionId }).lean()) as unknown as InvoiceDoc | null;
  if (!inv) return { ok: false, error: "Invoice not found" };
  if (inv.status !== "OPEN") return { ok: false, error: inv.status === "PAID" ? "Invoice is already paid" : "Invoice is void" };

  const refKey = method !== "CASH" && reference ? `${method}:${reference.replace(/\s+/g, "").toUpperCase()}` : undefined;
  if (refKey && (await Payment.exists({ institutionId, refKey }))) return { ok: false, error: "This transaction reference was already recorded" };

  const before = invoiceSummary(inv, rules.lateFee, paidOn, cal);
  if (amountMinor > before.balanceMinor) return { ok: false, error: `Amount is more than the balance (${formatMinor(before.balanceMinor, rules.currency)})` };
  const balanceAfter = before.balanceMinor - amountMinor;
  const settle = settleFields(balanceAfter, before.lateFeeMinor, paidOn);

  await ensureCashDayGuard(institutionId, paidOn);
  const run = async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    if (!(await enterCashDay(institutionId, paidOn, opts))) return "CLOSED" as const; // a close won the race: write nothing
    // Guard: only succeeds if nobody else changed the invoice since we read it.
    const claimed = await Invoice.updateOne(
      { _id: invoiceId, institutionId, status: "OPEN", paidMinor: inv.paidMinor, discountMinor: inv.discountMinor, lateRemitMinor: inv.lateRemitMinor },
      { $inc: { paidMinor: amountMinor }, ...(Object.keys(settle).length ? { $set: settle } : {}) },
      opts,
    );
    if (!claimed.modifiedCount) return null;
    let paymentId: unknown;
    try {
      const receiptNumber = pad("R", await reserveSeq(institutionId, "receipt", 1, txn));
      const [payment] = await Payment.create([{ institutionId, invoiceId, studentId: inv.studentId, amountMinor, method, reference, ...(refKey ? { refKey } : {}), paidOn, receiptNumber, receivedByMembershipId: actor.membershipId }], opts);
      paymentId = payment._id;
      await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "PAYMENT_RECORDED", entityType: "Invoice", entityId: invoiceId, metadata: { receiptNumber, amountMinor, method, paidOn, settled: balanceAfter === 0 } }], opts);
      return { paymentId: String(payment._id), receiptNumber };
    } catch (error) {
      if (!txn) { // standalone Mongo: undo our own writes
        if (paymentId) await Payment.deleteOne({ _id: paymentId, institutionId });
        await Invoice.updateOne({ _id: invoiceId, institutionId }, { $inc: { paidMinor: -amountMinor }, $set: { status: "OPEN" }, $unset: { settledOn: 1, lateFeeFrozenMinor: 1 } });
      }
      throw error;
    }
  };
  let done: Awaited<ReturnType<typeof run>>;
  try {
    done = await withOptionalTransaction(run);
  } catch (error) {
    if (isDup(error)) return { ok: false, error: String((error as Error).message).includes("refKey") ? "This transaction reference was already recorded" : "Could not issue a receipt number. Try again." };
    throw error;
  }
  if (done === "CLOSED") return { ok: false, error: CLOSED_DAY_ERROR };
  if (!done) return { ok: false, error: "The invoice changed while saving. Reload and try again." };
  return { ok: true, ...done, settled: balanceAfter === 0 };
}

/** Discount (within the scholarship cap) or late-fee remit. Needs a reason; audited. */
export async function applyAdjustment(input: unknown, actor: Actor): Promise<Fail | { ok: true; settled: boolean }> {
  const parsed = adjustmentInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid adjustment" };
  const { institutionId } = actor;
  const { invoiceId, kind, amountMinor, reason } = parsed.data;
  const rules = await feeRules(institutionId);
  const cal = await loadFeeCalendar(institutionId);
  if (!rules) return { ok: false, error: "Fee rules are not set up" };
  const inv = (await Invoice.findOne({ _id: invoiceId, institutionId }).lean()) as unknown as InvoiceDoc | null;
  if (!inv) return { ok: false, error: "Invoice not found" };
  if (inv.status !== "OPEN") return { ok: false, error: "Only open invoices can be adjusted" };

  const today = todayInDhaka();
  const now = invoiceSummary(inv, rules.lateFee, today, cal);
  const next = { ...inv };
  if (kind === "DISCOUNT") {
    const room = remainingDiscountMinor(inv.subtotalMinor, inv.discountMinor, rules.scholarshipCapPercent);
    if (amountMinor > room) return { ok: false, error: `Discounts are capped at ${rules.scholarshipCapPercent}% of the invoice. You can still give ${formatMinor(room, rules.currency)}.` };
    next.discountMinor += amountMinor;
  } else {
    if (amountMinor > now.lateDueMinor) return { ok: false, error: `Only ${formatMinor(now.lateDueMinor, rules.currency)} of late fee is currently charged` };
    next.lateRemitMinor += amountMinor;
    next.lateFeeFrozenMinor = now.lateFeeMinor; // a remit stops further accrual from today, so it stays permanent
  }
  const after = invoiceSummary(next, rules.lateFee, today, cal);
  if (after.totalMinor < inv.paidMinor) return { ok: false, error: "This is more than the unpaid balance. Money already received would exceed the bill." };
  const settle = { ...settleFields(after.balanceMinor, after.lateFeeMinor, today), ...(kind === "LATE_FEE_REMIT" ? { lateFeeFrozenMinor: now.lateFeeMinor } : {}) };

  const done = await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const claimed = await Invoice.updateOne(
      { _id: invoiceId, institutionId, status: "OPEN", paidMinor: inv.paidMinor, discountMinor: inv.discountMinor, lateRemitMinor: inv.lateRemitMinor },
      {
        $inc: kind === "DISCOUNT" ? { discountMinor: amountMinor } : { lateRemitMinor: amountMinor },
        $push: { adjustments: { kind, amountMinor, reason, byMembershipId: actor.membershipId, at: new Date() } },
        ...(Object.keys(settle).length ? { $set: settle } : {}),
      },
      opts,
    );
    if (!claimed.modifiedCount) return false;
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "FEE_ADJUSTMENT", entityType: "Invoice", entityId: invoiceId, metadata: { kind, amountMinor, reason, balanceBefore: now.balanceMinor, balanceAfter: after.balanceMinor } }], opts);
    return true;
  });
  if (!done) return { ok: false, error: "The invoice changed while saving. Reload and try again." };
  return { ok: true, settled: after.balanceMinor === 0 };
}

// ---------- corrections (append-only) ----------

/** Undo a payment with a REVERSAL row (negative, reasoned, audited). The original row is never edited or deleted. */
export async function reversePayment(input: unknown, actor: Actor): Promise<Fail | { ok: true; reversalNumber: string }> {
  const parsed = reversalInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid reversal" };
  const { institutionId } = actor;
  const { paymentId, reason } = parsed.data;
  const pay = (await Payment.findOne({ _id: paymentId, institutionId }).lean()) as unknown as PaymentDoc | null;
  if (!pay) return { ok: false, error: "Payment not found" };
  if (pay.kind === "REVERSAL") return { ok: false, error: "A reversal cannot be reversed" };
  if (await isCashDayClosed(institutionId, todayInDhaka())) return { ok: false, error: CLOSED_DAY_ERROR };
  if (await Payment.exists({ institutionId, reversesPaymentId: pay._id })) return { ok: false, error: "This payment was already reversed" };
  const inv = (await Invoice.findOne({ _id: pay.invoiceId, institutionId }).lean()) as unknown as InvoiceDoc | null;
  if (!inv || inv.status === "VOID" || inv.paidMinor < pay.amountMinor) return { ok: false, error: "This payment cannot be reversed" };

  const keepFrozen = inv.adjustments.some((a) => a.kind === "LATE_FEE_REMIT"); // a remit froze the late fee: keep it frozen on reopen
  const today = todayInDhaka();
  await ensureCashDayGuard(institutionId, today);
  const run = async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    if (!(await enterCashDay(institutionId, today, opts))) return "CLOSED" as const;
    const reversalNumber = pad("RV", await reserveSeq(institutionId, "reversal", 1, txn));
    let reversalId: unknown;
    let invoiceChanged = false;
    try {
      // 1. The unique index on reversesPaymentId makes a double reversal impossible.
      const [row] = await Payment.create([{ institutionId, invoiceId: pay.invoiceId, studentId: pay.studentId, kind: "REVERSAL", reversesPaymentId: pay._id, amountMinor: -pay.amountMinor, method: pay.method, paidOn: today, receiptNumber: reversalNumber, reason, receivedByMembershipId: actor.membershipId }], opts);
      reversalId = row._id;
      // 2. Reopen the invoice. Guarded so it fails if anything changed since we read it.
      const claimed = await Invoice.updateOne(
        { _id: inv._id, institutionId, status: { $in: ["OPEN", "PAID"] }, paidMinor: inv.paidMinor, discountMinor: inv.discountMinor, lateRemitMinor: inv.lateRemitMinor },
        { $inc: { paidMinor: -pay.amountMinor }, $set: { status: "OPEN" }, $unset: { settledOn: 1, ...(keepFrozen ? {} : { lateFeeFrozenMinor: 1 }) } },
        opts,
      );
      if (!claimed.modifiedCount) throw new Stale();
      invoiceChanged = true;
      // 3. Free the transaction reference so the correct entry can be recorded (derived dedupe key only).
      await Payment.updateOne({ _id: pay._id, institutionId }, { $unset: { refKey: 1 } }, opts);
      await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "PAYMENT_REVERSED", entityType: "Invoice", entityId: String(inv._id), metadata: { paymentId, receiptNumber: pay.receiptNumber, reversalNumber, amountMinor: pay.amountMinor, reason } }], opts);
      return reversalNumber;
    } catch (error) {
      if (!txn) { // standalone Mongo: undo our own writes
        if (invoiceChanged) {
          await Invoice.updateOne({ _id: inv._id, institutionId }, {
            $inc: { paidMinor: pay.amountMinor },
            $set: { status: inv.status, ...(inv.settledOn ? { settledOn: inv.settledOn } : {}), ...(inv.lateFeeFrozenMinor != null ? { lateFeeFrozenMinor: inv.lateFeeFrozenMinor } : {}) },
            $unset: { ...(inv.settledOn ? {} : { settledOn: 1 }), ...(inv.lateFeeFrozenMinor != null ? {} : { lateFeeFrozenMinor: 1 }) },
          });
        }
        if (reversalId) await Payment.deleteOne({ _id: reversalId, institutionId });
      }
      throw error;
    }
  };
  try {
    const result = await withOptionalTransaction(run);
    if (result === "CLOSED") return { ok: false, error: CLOSED_DAY_ERROR };
    return { ok: true, reversalNumber: result };
  } catch (error) {
    if (error instanceof Stale) return { ok: false, error: "The invoice changed while saving. Reload and try again." };
    if (isDup(error)) return { ok: false, error: "This payment was already reversed" };
    throw error;
  }
}

/** Cancel an invoice issued by mistake. Only when nothing was received (reverse payments first). */
export async function voidInvoice(input: unknown, actor: Actor): Promise<Fail | { ok: true }> {
  const parsed = voidInvoiceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  const { institutionId } = actor;
  const { invoiceId, reason } = parsed.data;
  const inv = (await Invoice.findOne({ _id: invoiceId, institutionId }).lean()) as unknown as InvoiceDoc | null;
  if (!inv) return { ok: false, error: "Invoice not found" };
  if (inv.status === "VOID") return { ok: false, error: "Invoice is already void" };
  if (inv.status !== "OPEN" || inv.paidMinor > 0) return { ok: false, error: "Reverse the payments on this invoice before voiding it" };
  const done = await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const claimed = await Invoice.updateOne(
      { _id: invoiceId, institutionId, status: "OPEN", paidMinor: 0 },
      { $set: { status: "VOID", voidReason: reason, voidedAt: new Date(), voidedByMembershipId: actor.membershipId } },
      opts,
    );
    if (!claimed.modifiedCount) return false;
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "INVOICE_VOIDED", entityType: "Invoice", entityId: invoiceId, metadata: { number: inv.invoiceNumber, subtotalMinor: inv.subtotalMinor, reason } }], opts);
    return true;
  });
  return done ? { ok: true } : { ok: false, error: "The invoice changed while saving. Reload and try again." };
}

// ---------- reads ----------

type Filter = { status?: string; q?: string; page?: number };

export async function listInvoices(actor: Actor, filter: Filter = {}) {
  const { institutionId } = actor;
  const rules = await feeRules(institutionId);
  const cal = await loadFeeCalendar(institutionId);
  const today = todayInDhaka();
  const query: Record<string, unknown> = { institutionId, status: { $ne: "VOID" } };
  if (filter.status === "PAID") query.status = "PAID";
  if (filter.status === "OPEN") query.status = "OPEN";
  if (filter.status === "OVERDUE") Object.assign(query, { status: "OPEN", dueDate: { $lt: overdueCutoff(today, cal) } });
  const q = filter.q?.trim();
  if (q) {
    const re = new RegExp(`^${escapeRe(q)}`, "i"); // prefix, so the indexes can serve it
    const ids = await Student.find({ institutionId, $or: [{ studentNumber: re }, { firstName: re }, { lastName: re }] }).select("_id").limit(200).lean();
    query.studentId = { $in: ids.map((s: { _id: unknown }) => s._id) };
  }
  const size = 25;
  const skip = (Math.max(1, Math.floor(filter.page ?? 1)) - 1) * size;
  const [rows, total] = await Promise.all([
    Invoice.find(query).sort({ dueDate: 1, invoiceNumber: 1 }).skip(skip).limit(size).lean() as unknown as Promise<InvoiceDoc[]>,
    Invoice.countDocuments(query),
  ]);
  const studentIds = [...new Set(rows.map((r) => String(r.studentId)))];
  const students = studentIds.length ? ((await Student.find({ institutionId, _id: { $in: studentIds } }).lean()) as unknown as Array<{ _id: unknown; studentNumber: string; firstName: string; lastName?: string }>) : [];
  const names = new Map(students.map((s) => [String(s._id), { number: s.studentNumber, name: [s.firstName, s.lastName].filter(Boolean).join(" ") }]));
  return {
    total, pageSize: size, currency: rules?.currency ?? "BDT",
    rows: rows.map((r) => {
      const s = rules ? invoiceSummary(r, rules.lateFee, today, cal) : null;
      return { id: String(r._id), studentId: String(r.studentId), number: r.invoiceNumber, period: r.period, dueDate: r.dueDate, status: r.status, student: names.get(String(r.studentId)) ?? { number: "?", name: "—" }, totalMinor: s?.totalMinor ?? r.subtotalMinor, balanceMinor: s?.balanceMinor ?? r.subtotalMinor, overdue: s?.overdue ?? false };
    }),
  };
}

export async function getInvoiceDetail(actor: Actor, invoiceId: string) {
  if (!idOk(invoiceId)) return null;
  const { institutionId } = actor;
  const inv = (await Invoice.findOne({ _id: invoiceId, institutionId }).lean()) as unknown as InvoiceDoc | null;
  const rules = await feeRules(institutionId);
  const cal = await loadFeeCalendar(institutionId);
  if (!inv || !rules) return null;
  const [student, payments] = await Promise.all([
    Student.findOne({ _id: inv.studentId, institutionId }).lean() as unknown as Promise<{ studentNumber: string; firstName: string; lastName?: string } | null>,
    Payment.find({ institutionId, invoiceId }).sort({ createdAt: 1 }).lean() as unknown as Promise<PaymentDoc[]>,
  ]);
  const reversed = new Set(payments.filter((p) => p.kind === "REVERSAL").map((p) => String((p as unknown as { reversesPaymentId: unknown }).reversesPaymentId)));
  const today = todayInDhaka();
  return {
    invoice: { id: String(inv._id), number: inv.invoiceNumber, period: inv.period, dueDate: inv.dueDate, status: inv.status, settledOn: inv.settledOn, lines: inv.lines, subtotalMinor: inv.subtotalMinor, discountMinor: inv.discountMinor, paidMinor: inv.paidMinor, voidReason: inv.voidReason, adjustments: inv.adjustments.map((a) => ({ ...a, at: a.at.toISOString() })) },
    summary: invoiceSummary(inv, rules.lateFee, today, cal),
    currency: rules.currency,
    scholarshipCapPercent: rules.scholarshipCapPercent,
    student: student ? { id: String(inv.studentId), number: student.studentNumber, name: [student.firstName, student.lastName].filter(Boolean).join(" ") } : { id: "", number: "?", name: "—" },
    payments: payments.map((p) => ({ id: String(p._id), receiptNumber: p.receiptNumber, amountMinor: p.amountMinor, method: p.method, reference: p.reference, paidOn: p.paidOn, kind: p.kind ?? "PAYMENT", reason: p.reason, reversed: reversed.has(String(p._id)) })),
  };
}

export async function getReceipt(actor: Actor, paymentId: string) {
  if (!idOk(paymentId)) return null;
  const { institutionId } = actor;
  const pay = (await Payment.findOne({ _id: paymentId, institutionId }).lean()) as unknown as PaymentDoc | null;
  if (!pay) return null;
  const detail = await getInvoiceDetail(actor, String(pay.invoiceId));
  if (!detail) return null;
  const reversed = detail.payments.find((p) => p.id === String(pay._id))?.reversed ?? false;
  return { receipt: { receiptNumber: pay.receiptNumber, amountMinor: pay.amountMinor, method: pay.method, reference: pay.reference, paidOn: pay.paidOn, kind: pay.kind ?? "PAYMENT", reason: pay.reason, reversed }, ...detail };
}

export async function collectionSummary(actor: Actor) {
  return summarizeCollections(actor, false);
}

/** Dashboard only needs overdue invoices. Use the same balance and accrual math,
 * but let the compound institution/status/dueDate index exclude other invoices upfront. */
export async function overdueInvoiceCount(actor: Actor): Promise<number> {
  return (await summarizeCollections(actor, true)).overdueCount;
}

async function summarizeCollections(actor: Actor, overdueOnly: boolean) {
  const { institutionId } = actor;
  const rules = await feeRules(institutionId);
  const cal = await loadFeeCalendar(institutionId);
  const today = todayInDhaka();
  const cutoff = overdueCutoff(today, cal);
  const out = { currency: rules?.currency ?? "BDT", invoices: 0, billedMinor: 0, collectedMinor: 0, outstandingMinor: 0, overdueCount: 0, overdueMinor: 0 };
  if (!rules) return out;
  const accrual = rules.lateFee.mode !== "NONE";
  const principal = { $max: [0, { $subtract: ["$subtotalMinor", "$discountMinor"] }] };
  // Late fee already fixed (settled or remitted); 0 when none has accrued.
  const fixedLate = { $max: [0, { $subtract: [{ $ifNull: ["$lateFeeFrozenMinor", 0] }, "$lateRemitMinor"] }] };
  // Open, past due, unfrozen invoices with a late-fee rule still accrue: those are summed in code below.
  const accruing = { $and: [{ $eq: ["$status", "OPEN"] }, { $lt: ["$dueDate", cutoff] }, { $eq: [{ $type: "$lateFeeFrozenMinor" }, "missing"] }, accrual] };
  const aggregated = Invoice.aggregate([
    { $match: { institutionId: new Types.ObjectId(String(institutionId)), ...(overdueOnly ? { status: "OPEN", dueDate: { $lt: cutoff } } : { status: { $ne: "VOID" } }) } },
    { $addFields: { accruing, total: { $add: [principal, fixedLate] } } },
    { $addFields: { balance: { $max: [0, { $subtract: ["$total", "$paidMinor"] }] }, overdue: { $and: [{ $eq: ["$status", "OPEN"] }, { $lt: ["$dueDate", cutoff] }] } } },
    { $group: {
      _id: "$accruing", n: { $sum: 1 }, billed: { $sum: "$total" }, collected: { $sum: "$paidMinor" }, outstanding: { $sum: "$balance" },
      overdueCount: { $sum: { $cond: [{ $and: ["$overdue", { $gt: ["$balance", 0] }] }, 1, 0] } },
      overdueMinor: { $sum: { $cond: [{ $and: ["$overdue", { $gt: ["$balance", 0] }] }, "$balance", 0] } },
    } },
  ]) as unknown as Promise<Array<{ _id: boolean; n: number; billed: number; collected: number; outstanding: number; overdueCount: number; overdueMinor: number }>>;
  // Late-fee accrual pass is independent of the aggregate: run both at once (one wave, not two).
  const accruedPass = async () => {
    const acc = { billed: 0, outstanding: 0, overdueCount: 0, overdueMinor: 0 };
    if (!accrual) return acc;
    const cursor = Invoice.find({ institutionId, status: "OPEN", dueDate: { $lt: cutoff }, lateFeeFrozenMinor: { $exists: false } }).select("subtotalMinor discountMinor lateFeeFrozenMinor lateRemitMinor paidMinor dueDate status").lean().cursor();
    for await (const doc of cursor) {
      const s = invoiceSummary(doc as unknown as InvoiceDoc, rules.lateFee, today, cal);
      acc.billed += s.totalMinor; acc.outstanding += s.balanceMinor;
      if (s.overdue) { acc.overdueCount += 1; acc.overdueMinor += s.balanceMinor; }
    }
    return acc;
  };
  const [rows, acc] = await Promise.all([aggregated, accruedPass()]);
  for (const r of rows) {
    out.invoices += r.n;
    out.collectedMinor += r.collected;
    if (r._id) continue; // accruing group: billed/outstanding come from the per-invoice pass
    out.billedMinor += r.billed; out.outstandingMinor += r.outstanding; out.overdueCount += r.overdueCount; out.overdueMinor += r.overdueMinor;
  }
  out.billedMinor += acc.billed; out.outstandingMinor += acc.outstanding; out.overdueCount += acc.overdueCount; out.overdueMinor += acc.overdueMinor;
  return out;
}

const MAX_ARREARS_ROWS = 20_000;
const daysBetween = (from: string, to: string) => Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000));

/**
 * Overdue, unpaid invoices as a spreadsheet file (oldest first). Needs fees:read (the action layer checks it) and
 * writes an audit event, because it exports every indebted student's name in one go.
 */
export async function exportArrearsCsv(actor: Actor): Promise<{ csv: string; rows: number; truncated: boolean; today: string }> {
  const { institutionId } = actor;
  const rules = await feeRules(institutionId);
  const cal = await loadFeeCalendar(institutionId);
  const today = todayInDhaka();
  if (!rules) return { csv: toCsv(["Message"], [["Fee rules not set up"]]), rows: 0, truncated: false, today };
  const invoices = (await Invoice.find({ institutionId, status: "OPEN", dueDate: { $lt: overdueCutoff(today, cal) } })
    .sort({ dueDate: 1, invoiceNumber: 1 })
    .limit(MAX_ARREARS_ROWS + 1)
    .lean()) as unknown as InvoiceDoc[];
  const truncated = invoices.length > MAX_ARREARS_ROWS;
  const rowsIn = truncated ? invoices.slice(0, MAX_ARREARS_ROWS) : invoices;
  const studentIds = [...new Set(rowsIn.map((i) => String(i.studentId)))];
  const students = studentIds.length
    ? ((await Student.find({ institutionId, _id: { $in: studentIds } }).lean()) as unknown as Array<{ _id: unknown; studentNumber: string; firstName: string; lastName?: string; sectionId?: unknown }>)
    : [];
  const sectionIds = [...new Set(students.map((s) => s.sectionId).filter(Boolean).map(String))];
  const sections = sectionIds.length ? ((await Section.find({ institutionId, _id: { $in: sectionIds } }).lean()) as unknown as Array<{ _id: unknown; name: string; gradeLevelId: unknown }>) : [];
  const gradeIds = [...new Set(sections.map((s) => String(s.gradeLevelId)))];
  const grades = gradeIds.length ? ((await GradeLevel.find({ institutionId, _id: { $in: gradeIds } }).lean()) as unknown as Array<{ _id: unknown; name: string }>) : [];
  const gradeName = new Map(grades.map((g) => [String(g._id), g.name]));
  const sectionLabel = new Map(sections.map((s) => [String(s._id), `${gradeName.get(String(s.gradeLevelId)) ?? ""} ${s.name}`.trim()]));
  const byStudent = new Map(students.map((s) => [String(s._id), s]));

  const out: unknown[][] = [];
  for (const inv of rowsIn) {
    const sum = invoiceSummary(inv, rules.lateFee, today, cal);
    if (sum.balanceMinor <= 0) continue;
    const st = byStudent.get(String(inv.studentId));
    out.push([
      st?.studentNumber ?? "", st ? [st.firstName, st.lastName].filter(Boolean).join(" ") : "", st?.sectionId ? sectionLabel.get(String(st.sectionId)) ?? "" : "",
      inv.invoiceNumber, inv.period, inv.dueDate, sum.effectiveDueDate, daysBetween(sum.effectiveDueDate, today),
      minorToDecimal(sum.totalMinor), minorToDecimal(inv.paidMinor ?? 0), minorToDecimal(sum.balanceMinor),
    ]);
  }
  await AuditEvent.create({ institutionId, actorMembershipId: actor.membershipId, action: "ARREARS_EXPORTED", entityType: "Invoice", entityId: today, metadata: { rows: out.length, truncated } });
  const csv = toCsv(
    ["Student no.", "Student", "Class", "Invoice", "Period", "Due date", "Effective due date", "Days overdue", `Total (${rules.currency})`, `Paid (${rules.currency})`, `Balance (${rules.currency})`],
    out,
  );
  return { csv, rows: out.length, truncated, today };
}

/** Everything one student owes and has paid, newest invoice first. Voided invoices are left out. */
export async function studentStatement(actor: Actor, studentId: string) {
  if (!idOk(studentId)) return null;
  const { institutionId } = actor;
  const [rules, cal, student] = await Promise.all([
    feeRules(institutionId),
    loadFeeCalendar(institutionId),
    Student.findOne({ _id: studentId, institutionId }).lean() as unknown as Promise<{ studentNumber: string; firstName: string; lastName?: string; status?: string } | null>,
  ]);
  if (!student || !rules) return null;
  const today = todayInDhaka();
  const invoices = (await Invoice.find({ institutionId, studentId, status: { $ne: "VOID" } }).sort({ period: -1, invoiceNumber: -1 }).limit(200).lean()) as unknown as InvoiceDoc[];
  const payments = invoices.length
    ? ((await Payment.find({ institutionId, studentId, invoiceId: { $in: invoices.map((i) => i._id) } }).sort({ createdAt: 1 }).lean()) as unknown as PaymentDoc[])
    : [];
  const totals = { totalMinor: 0, paidMinor: 0, balanceMinor: 0, overdueMinor: 0 };
  const rows = invoices.map((inv) => {
    const sum = invoiceSummary(inv, rules.lateFee, today, cal);
    totals.totalMinor += sum.totalMinor;
    totals.paidMinor += inv.paidMinor ?? 0;
    totals.balanceMinor += sum.balanceMinor;
    if (sum.overdue) totals.overdueMinor += sum.balanceMinor;
    return {
      id: String(inv._id), number: inv.invoiceNumber, period: inv.period, dueDate: inv.dueDate, status: inv.status, overdue: sum.overdue,
      totalMinor: sum.totalMinor, paidMinor: inv.paidMinor ?? 0, balanceMinor: sum.balanceMinor,
      payments: payments.filter((p) => String(p.invoiceId) === String(inv._id)).map((p) => ({ id: String(p._id), receiptNumber: p.receiptNumber, amountMinor: p.amountMinor, method: p.method, paidOn: p.paidOn, kind: p.kind ?? "PAYMENT" })),
    };
  });
  return { currency: rules.currency, student: { id: studentId, number: student.studentNumber, name: [student.firstName, student.lastName].filter(Boolean).join(" "), status: student.status ?? "ACTIVE" }, asOf: today, totals, invoices: rows };
}
