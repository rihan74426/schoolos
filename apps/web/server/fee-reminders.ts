import "server-only";
import { alertLocale, DEFAULT_FEE_REMINDER_TEMPLATES, formatMinor, institutionPolicySchema, invoiceSummary, normalizeBdPhone, renderTemplate, smsSegments } from "@schoolos/core";
import { AuditEvent, Guardian, Institution, Invoice, MessagingChannel, NotificationJob, Student, tenantBulkWrite } from "@schoolos/db";
import { todayInDhaka } from "./dates";
import { getInstitutionPolicy } from "./policy";
import { rotate } from "./rotate";
import { loadFeeCalendar } from "./fee-calendar";

const BATCH = 500; // invoices per page; a run keeps paging until none are left (or the caller's budget ends)
const addDays = (date: string, days: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Queue one "fee due soon" SMS per invoice and opted-in guardian phone. Runs from a daily scheduler. Only when the
 * school switched reminders on (policy.messaging.feeReminder) and has an active SMS channel. The idempotency key is
 * per invoice and guardian, so reruns, missed days and overlapping windows never send twice.
 */
/** A due date can move past at most this many closed days (a holiday is at most 60 days), so older written dates cannot still be upcoming. */
const MAX_CLOSED_RUN = 60;

export async function enqueueFeeReminders(institutionId: unknown, today: string = todayInDhaka(), deadline?: number) {
  const doc = await getInstitutionPolicy(institutionId);
  if (!doc) return { queued: 0 };
  const policy = doc.policy as { fees: { currency?: string; lateFee: unknown } & Record<string, unknown>; messaging?: unknown };
  const cfg = institutionPolicySchema.shape.messaging.parse(policy.messaging).feeReminder;
  if (!cfg.enabled) return { queued: 0 };
  if (!(await MessagingChannel.exists({ institutionId, kind: "SMS", active: true }))) return { queued: 0 };

  const cal = await loadFeeCalendar(institutionId);
  const page = async (after: unknown) => {
    const invoices = (await Invoice.find({ institutionId, status: "OPEN", dueDate: { $gte: addDays(today, -MAX_CLOSED_RUN), $lte: addDays(today, cfg.daysBefore) }, ...(after ? { _id: { $gt: after } } : {}) })
      .sort({ _id: 1 })
      .limit(BATCH)
      .lean()) as unknown as Array<Record<string, unknown> & { _id: unknown; studentId: unknown; dueDate: string }>;
    if (!invoices.length) return { queued: 0, last: null as unknown, more: false };

    const studentIds = [...new Set(invoices.map((i) => String(i.studentId)))];
    const [school, students, guardians] = await Promise.all([
      Institution.findOne({ _id: institutionId }).select("name defaultLocale").lean() as unknown as Promise<{ name: string; defaultLocale?: string } | null>,
      Student.find({ institutionId, _id: { $in: studentIds }, status: "ACTIVE" }).lean() as unknown as Promise<Array<{ _id: unknown; firstName: string; lastName?: string }>>,
      Guardian.find({ institutionId, "consent.sms": true, "studentLinks.studentId": { $in: studentIds } }).lean() as unknown as Promise<
        Array<{ _id: unknown; phone?: string; alertLocale?: string; studentLinks: Array<{ studentId: unknown }> }>
      >,
    ]);
    const studentById = new Map(students.map((s) => [String(s._id), s]));
    const templateFor = (g: { alertLocale?: string }) => (alertLocale(g.alertLocale, school?.defaultLocale) === "bn" ? DEFAULT_FEE_REMINDER_TEMPLATES.bn : DEFAULT_FEE_REMINDER_TEMPLATES.en);
    const currency = policy.fees.currency ?? "BDT";

    const ops: Array<{ updateOne: { filter: Record<string, unknown>; update: Record<string, unknown>; upsert: true } }> = [];
    for (const invoice of invoices) {
      const sid = String(invoice.studentId);
      const student = studentById.get(sid);
      if (!student) continue; // withdrawn: no reminders
      const { balanceMinor, effectiveDueDate: dueOn } = invoiceSummary(invoice, policy.fees.lateFee, today, cal);
      if (balanceMinor <= 0) continue;
      // The reminder goes by the date the fee is really due (a due date on a closed day moves to the next open day).
      if (dueOn < today || dueOn > addDays(today, cfg.daysBefore)) continue;
      const seen = new Set<string>();
      for (const guardian of guardians) {
        if (!guardian.studentLinks.some((l) => String(l.studentId) === sid)) continue;
        const to = guardian.phone ? normalizeBdPhone(guardian.phone) : null;
        if (!to || seen.has(to)) continue;
        seen.add(to);
        const text = renderTemplate(templateFor(guardian), {
          student: [student.firstName, student.lastName].filter(Boolean).join(" "),
          amount: formatMinor(balanceMinor, currency),
          date: dueOn,
          school: school?.name ?? "",
        }).trim();
        const segments = smsSegments(text).segments;
        const key = `feeremind:${String(invoice._id)}:${String(guardian._id)}`;
        ops.push({
          updateOne: {
            filter: { institutionId, idempotencyKey: key },
            update: { $setOnInsert: { institutionId, idempotencyKey: key, kind: "FEE_REMINDER", channel: "SMS", studentId: student._id, guardianId: guardian._id, to, text, segments, status: "QUEUED", attempts: 0, nextAttemptAt: new Date() } },
            upsert: true,
          },
        });
      }
    }
    const last = invoices[invoices.length - 1]._id;
    const more = invoices.length === BATCH;
    if (!ops.length) return { queued: 0, last, more };
    const res = await tenantBulkWrite(NotificationJob, institutionId, ops, { ordered: false });
    if (res.upsertedCount) {
      await AuditEvent.create({ institutionId, action: "FEE_REMINDERS_QUEUED", entityType: "Invoice", entityId: today, metadata: { date: today, daysBefore: cfg.daysBefore, queued: res.upsertedCount } });
    }
    return { queued: res.upsertedCount, last, more };
  };
  // Page through every due invoice by _id so a busy day never leaves a fixed group unreminded.
  let queued = 0;
  let after: unknown = null;
  let complete = true;
  for (;;) {
    if (deadline !== undefined && Date.now() > deadline) { complete = false; break; } // out of time: report it, never hide it
    const r = await page(after);
    queued += r.queued;
    if (!r.more) break;
    after = r.last;
  }
  return { queued, complete };
}

export async function enqueueAllFeeReminders(today: string = todayInDhaka(), budgetMs = 45_000) {
  const ids = rotate((await Institution.find({}).distinct("_id")) as unknown[]);
  const totals = { schools: 0, queued: 0, skipped: 0, failed: 0, incomplete: 0 };
  const startedAt = Date.now();
  for (const id of ids) {
    if (Date.now() - startedAt > budgetMs) { totals.skipped += 1; continue; }
    try {
      const r = await enqueueFeeReminders(id, today, startedAt + budgetMs);
      totals.queued += r.queued;
      if (r.complete === false) { totals.incomplete += 1; console.error("fee reminders incomplete", String(id)); }
      totals.schools += 1;
    } catch (error) {
      totals.failed += 1; // one school's problem must not stop the others
      console.error("fee reminders failed", String(id), error instanceof Error ? error.message : error);
    }
  }
  return totals;
}
