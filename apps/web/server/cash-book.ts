import "server-only";
import { can } from "@schoolos/core";
import { Invoice, Payment, Student } from "@schoolos/db";
import type { Actor } from "./auth";
import { isRealSchoolDate, todayInDhaka } from "./dates";
import { getInstitutionPolicy } from "./policy";

const METHODS = ["CASH", "BANK", "BKASH", "NAGAD", "OTHER"] as const;
const MAX_LINES = 2000;
type Pay = { _id: unknown; invoiceId: unknown; studentId: unknown; kind: "PAYMENT" | "REVERSAL"; amountMinor: number; method: string; reference?: string; reason?: string; receiptNumber: string };

export type CashBook = {
  date: string;
  currency: string;
  netMinor: number;
  cashMinor: number;
  truncated: boolean;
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
  const [policy, pays] = await Promise.all([
    getInstitutionPolicy(institutionId),
    Payment.find({ institutionId, paidOn: date }).sort({ receiptNumber: 1 }).limit(MAX_LINES + 1).lean() as unknown as Promise<Pay[]>,
  ]);
  const truncated = pays.length > MAX_LINES;
  const rows = truncated ? pays.slice(0, MAX_LINES) : pays;
  const invIds = [...new Set(rows.map((p) => String(p.invoiceId)))];
  const stuIds = [...new Set(rows.map((p) => String(p.studentId)))];
  const [invoices, students] = await Promise.all([
    invIds.length ? (Invoice.find({ institutionId, _id: { $in: invIds } }, "invoiceNumber").lean() as unknown as Promise<Array<{ _id: unknown; invoiceNumber: string }>>) : [],
    stuIds.length ? (Student.find({ institutionId, _id: { $in: stuIds } }, "studentNumber firstName lastName").lean() as unknown as Promise<Array<{ _id: unknown; studentNumber: string; firstName: string; lastName?: string }>>) : [],
  ]);
  const inv = new Map(invoices.map((i) => [String(i._id), i.invoiceNumber]));
  const stu = new Map(students.map((s) => [String(s._id), `${s.studentNumber} ${[s.firstName, s.lastName].filter(Boolean).join(" ")}`]));
  const groups = METHODS.map((method) => {
    const lines = rows.filter((p) => p.method === method).map((p) => ({
      receipt: p.receiptNumber, kind: p.kind, student: stu.get(String(p.studentId)) ?? "", invoice: inv.get(String(p.invoiceId)) ?? "",
      reference: p.reference ?? "", reason: p.kind === "REVERSAL" ? p.reason ?? "" : "", amountMinor: p.amountMinor,
    }));
    return { method, lines, netMinor: lines.reduce((n, l) => n + l.amountMinor, 0) };
  }).filter((g) => g.lines.length);
  return {
    date,
    currency: (policy?.policy as { fees?: { currency?: string } } | undefined)?.fees?.currency ?? "BDT",
    netMinor: groups.reduce((n, g) => n + g.netMinor, 0),
    cashMinor: groups.find((g) => g.method === "CASH")?.netMinor ?? 0,
    truncated,
    groups,
  };
}
