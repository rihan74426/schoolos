import "server-only";
import { can, minorToDecimal, toCsv } from "@schoolos/core";
import { AuditEvent, GradeLevel, Invoice, Payment, Section, Student } from "@schoolos/db";
import type { Actor } from "./auth";
import { AuthError } from "./auth";
import { getInstitutionPolicy } from "./policy";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;
const MAX_ROWS = 20_000;
const METHODS = ["CASH", "BANK", "BKASH", "NAGAD", "OTHER"];
type Fail = { ok: false; error: string };
type Pay = { _id: unknown; invoiceId: unknown; studentId: unknown; kind: "PAYMENT" | "REVERSAL"; amountMinor: number; method: string; reference?: string; reason?: string; paidOn: string; receiptNumber: string };

const real = (d: string) => DAY.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const span = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000 + 1;

/**
 * Money received per payment date (school days, inclusive): every payment and reversal with its receipt, method and invoice.
 * Reversals appear as negative lines on the date they were recorded, so the net matches the cash book. Ends with a net total per method.
 */
export async function exportCollectionCsv(actor: Actor, q: { from: string; to: string; method?: string }): Promise<Fail | { ok: true; csv: string; rows: number; netMinor: number }> {
  if (!can(actor.role, "fees:read")) throw new AuthError(403, "Your role cannot export fees");
  if (!real(q.from) || !real(q.to) || q.from > q.to) return { ok: false, error: "Choose a valid date range" };
  if (span(q.from, q.to) > MAX_DAYS) return { ok: false, error: `Choose at most ${MAX_DAYS} days` };
  const method = q.method && METHODS.includes(q.method) ? q.method : undefined;
  const { institutionId } = actor;
  const policy = await getInstitutionPolicy(institutionId);
  const currency = (policy?.policy as { fees?: { currency?: string } } | undefined)?.fees?.currency ?? "BDT";

  const pays = (await Payment.find({ institutionId, paidOn: { $gte: q.from, $lte: q.to }, ...(method ? { method } : {}) }).sort({ paidOn: 1, receiptNumber: 1 }).limit(MAX_ROWS + 1).lean()) as unknown as Pay[];
  if (pays.length > MAX_ROWS) return { ok: false, error: "Too many payments: choose a shorter range" };
  const invIds = [...new Set(pays.map((p) => String(p.invoiceId)))];
  const stuIds = [...new Set(pays.map((p) => String(p.studentId)))];
  const [invoices, students] = await Promise.all([
    invIds.length ? (Invoice.find({ institutionId, _id: { $in: invIds } }, "invoiceNumber period").lean() as unknown as Promise<Array<{ _id: unknown; invoiceNumber: string; period: string }>>) : [],
    stuIds.length ? (Student.find({ institutionId, _id: { $in: stuIds } }, "studentNumber firstName lastName sectionId").lean() as unknown as Promise<Array<{ _id: unknown; studentNumber: string; firstName: string; lastName?: string; sectionId?: unknown }>>) : [],
  ]);
  const secIds = [...new Set(students.map((s) => s.sectionId).filter(Boolean).map(String))];
  const sections = secIds.length ? ((await Section.find({ institutionId, _id: { $in: secIds } }).lean()) as unknown as Array<{ _id: unknown; name: string; gradeLevelId: unknown }>) : [];
  const gIds = [...new Set(sections.map((s) => String(s.gradeLevelId)))];
  const grades = gIds.length ? ((await GradeLevel.find({ institutionId, _id: { $in: gIds } }).lean()) as unknown as Array<{ _id: unknown; name: string }>) : [];
  const gName = new Map(grades.map((g) => [String(g._id), g.name]));
  const secLabel = new Map(sections.map((s) => [String(s._id), `${gName.get(String(s.gradeLevelId)) ?? ""} ${s.name}`.trim()]));
  const inv = new Map(invoices.map((i) => [String(i._id), i]));
  const stu = new Map(students.map((s) => [String(s._id), s]));

  const byMethod = new Map<string, number>();
  let net = 0;
  const rows: unknown[][] = pays.map((p) => {
    net += p.amountMinor;
    byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amountMinor);
    const s = stu.get(String(p.studentId)), i = inv.get(String(p.invoiceId));
    return [p.paidOn, p.receiptNumber, p.kind === "REVERSAL" ? "Reversal" : "Payment", s?.studentNumber ?? "", s ? [s.firstName, s.lastName].filter(Boolean).join(" ") : "", s?.sectionId ? secLabel.get(String(s.sectionId)) ?? "" : "", i?.invoiceNumber ?? "", i?.period ?? "", p.method, p.reference ?? "", minorToDecimal(p.amountMinor), p.kind === "REVERSAL" ? p.reason ?? "" : ""];
  });
  const count = rows.length;
  for (const m of METHODS) if (byMethod.has(m)) rows.push(["", "", "Net total", "", "", "", "", "", m, "", minorToDecimal(byMethod.get(m) ?? 0), ""]);
  rows.push(["", "", "Net total", "", "", "", "", "", "ALL", "", minorToDecimal(net), ""]);
  await AuditEvent.create({ institutionId, actorMembershipId: actor.membershipId, action: "COLLECTION_EXPORTED", entityType: "Payment", entityId: `${q.from}..${q.to}`, metadata: { rows: count, netMinor: net, method: method ?? "all" } });
  const csv = toCsv(["Date", "Receipt", "Type", "Student no.", "Student", "Class", "Invoice", "Period", "Method", "Reference", `Amount (${currency})`, "Reason"], rows);
  return { ok: true, csv, rows: count, netMinor: net };
}
