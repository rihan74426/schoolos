import "server-only";
import { can } from "@schoolos/core";
import { CashClose, Invoice, Payment, Staff, Student } from "@schoolos/db";
import type { Actor } from "./auth";
import { isRealSchoolDate, todayInDhaka } from "./dates";
import { getInstitutionPolicy } from "./policy";

const METHODS = ["CASH", "BANK", "BKASH", "NAGAD", "OTHER"] as const;
const MAX_LINES = 2000;
type Pay = { _id: unknown; invoiceId: unknown; studentId: unknown; kind: "PAYMENT" | "REVERSAL"; amountMinor: number; method: string; reference?: string; reason?: string; receiptNumber: string; receivedByMembershipId?: unknown };

export type CashBook = {
  date: string;
  currency: string;
  netMinor: number;
  cashMinor: number;
  truncated: boolean;
  /** Set when the day was closed. `changed` = live totals no longer equal the totals at closing. */
  closed: { netMinor: number; cashMinor: number; paymentCount: number; changed: boolean } | null;
  /** Who took the money (from their staff profile); name is empty when unknown. */
  receivers: Array<{ name: string; count: number; cashMinor: number; netMinor: number }>;
  canClose: boolean;
  canReopen: boolean;
  groups: Array<{
    method: string;
    netMinor: number;
    lines: Array<{ receipt: string; kind: "PAYMENT" | "REVERSAL"; student: string; invoice: string; reference: string; reason: string; amountMinor: number }>;
  }>;
};

/** One school day's money received, grouped by method, with a net per method and the cash to hand over. Reversals are negative lines on the day they were recorded. Null without `fees:read`. */
export async function getCashBook(actor: Actor, dateInput?: string): Promise<CashBook | null> {
  if (!can(actor.role, "fees:read")) return null;
  const date = dateInput && isRealSchoolDate(dateInput) ? dateInput : todayInDhaka();
  const { institutionId } = actor;
  const [closeRow, policy, pays] = await Promise.all([
    CashClose.findOne({ institutionId, date }).lean() as unknown as Promise<{ netMinor: number; cashMinor: number; paymentCount: number } | null>,
    getInstitutionPolicy(institutionId),
    Payment.find({ institutionId, paidOn: date }).sort({ receiptNumber: 1 }).limit(MAX_LINES + 1).lean() as unknown as Promise<Pay[]>,
  ]);
  const truncated = pays.length > MAX_LINES;
  const rows = truncated ? pays.slice(0, MAX_LINES) : pays;
  const invIds = [...new Set(rows.map((p) => String(p.invoiceId)))];
  const stuIds = [...new Set(rows.map((p) => String(p.studentId)))];
  const recvIds = [...new Set(rows.map((p) => (p.receivedByMembershipId ? String(p.receivedByMembershipId) : "")).filter(Boolean))];
  const [staff, invoices, students] = await Promise.all([
    recvIds.length ? (Staff.find({ institutionId, membershipId: { $in: recvIds } }, "membershipId fullName").lean() as unknown as Promise<Array<{ membershipId: unknown; fullName: string }>>) : [],
    invIds.length ? (Invoice.find({ institutionId, _id: { $in: invIds } }, "invoiceNumber").lean() as unknown as Promise<Array<{ _id: unknown; invoiceNumber: string }>>) : [],
    stuIds.length ? (Student.find({ institutionId, _id: { $in: stuIds } }, "studentNumber firstName lastName").lean() as unknown as Promise<Array<{ _id: unknown; studentNumber: string; firstName: string; lastName?: string }>>) : [],
  ]);
  const inv = new Map(invoices.map((i) => [String(i._id), i.invoiceNumber]));
  const stu = new Map(students.map((s) => [String(s._id), `${s.studentNumber} ${[s.firstName, s.lastName].filter(Boolean).join(" ")}`]));
  const staffName = new Map(staff.map((s) => [String(s.membershipId), s.fullName]));
  const byRecv = new Map<string, { name: string; count: number; cashMinor: number; netMinor: number }>();
  for (const p of rows) {
    const raw = p.receivedByMembershipId ? String(p.receivedByMembershipId) : "";
    const id = staffName.has(raw) ? raw : ""; // everyone without a staff profile in this school is one "not recorded" row
    const r = byRecv.get(id) ?? { name: staffName.get(id) ?? "", count: 0, cashMinor: 0, netMinor: 0 };
    r.count += 1;
    r.netMinor += p.amountMinor;
    if (p.method === "CASH") r.cashMinor += p.amountMinor;
    byRecv.set(id, r);
  }
  const groups = METHODS.map((method) => {
    const lines = rows.filter((p) => p.method === method).map((p) => ({
      receipt: p.receiptNumber, kind: p.kind, student: stu.get(String(p.studentId)) ?? "", invoice: inv.get(String(p.invoiceId)) ?? "",
      reference: p.reference ?? "", reason: p.kind === "REVERSAL" ? p.reason ?? "" : "", amountMinor: p.amountMinor,
    }));
    return { method, lines, netMinor: lines.reduce((n, l) => n + l.amountMinor, 0) };
  }).filter((g) => g.lines.length);
  const netMinor = groups.reduce((n, g) => n + g.netMinor, 0);
  const cashMinor = groups.find((g) => g.method === "CASH")?.netMinor ?? 0;
  const count = groups.reduce((n, g) => n + g.lines.length, 0);
  return {
    date,
    currency: (policy?.policy as { fees?: { currency?: string } } | undefined)?.fees?.currency ?? "BDT",
    netMinor,
    cashMinor,
    truncated,
    closed: closeRow ? { netMinor: closeRow.netMinor, cashMinor: closeRow.cashMinor, paymentCount: closeRow.paymentCount, changed: closeRow.netMinor !== netMinor || closeRow.cashMinor !== cashMinor || closeRow.paymentCount !== count } : null,
    receivers: [...byRecv.values()].sort((a, b) => b.netMinor - a.netMinor || a.name.localeCompare(b.name)),
    canClose: can(actor.role, "fees:write"),
    canReopen: can(actor.role, "fees:reverse"),
    groups,
  };
}
