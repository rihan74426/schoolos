import "server-only";
import { can } from "@schoolos/core";
import { Application, MarkSheet, NotificationJob } from "@schoolos/db";
import type { Actor } from "./auth";
import { sectionsMissingAttendance } from "./attendance";
import { todayInDhaka } from "./dates";
import { overdueInvoiceCount } from "./invoices";
import { weekGoalSummary } from "./goals";
import { boardCount } from "./plans";
import { followUpCounts, myDueCount, pendingOfferCount } from "./tasks";
import { applicationsKpi, buildKpis, type Kpi } from "@/lib/kpis";
import { daysSince } from "@/lib/task-wait";
import { tEn, type T } from "@/lib/t";

export type { Kpi } from "@/lib/kpis";

/** New applications nobody has looked at yet (public form or staff entered). Counts APPLIED only: once staff shortlist or decide, it leaves the tile. */
export async function admissionsTile(actor: Actor, t: T = tEn): Promise<Kpi | null> {
  if (!can(actor.role, "admissions:write")) return null;
  const { institutionId } = actor;
  const [n, oldest] = await Promise.all([Application.countDocuments({ institutionId, status: "APPLIED" }), oldestApplied(institutionId)]);
  return applicationsKpi(n, t, oldest);
}

/** Days the longest-waiting new application has waited (undefined when none). */
async function oldestApplied(institutionId: unknown): Promise<number | undefined> {
  const a = (await Application.findOne({ institutionId, status: "APPLIED" }, "createdAt").sort({ createdAt: 1 }).lean()) as unknown as { createdAt?: Date } | null;
  return a?.createdAt ? daysSince(a.createdAt, new Date()) : undefined;
}

async function oldestSubmittedSheet(institutionId: unknown): Promise<number | undefined> {
  const s = (await MarkSheet.findOne({ institutionId, status: "SUBMITTED" }, "submittedAt").sort({ submittedAt: 1 }).lean()) as unknown as { submittedAt?: Date } | null;
  return s?.submittedAt ? daysSince(s.submittedAt, new Date()) : undefined;
}

/** Role-aware headline numbers. Each query runs only if the role may open the page behind it; `buildKpis` makes the tiles. */
export async function getKpis(actor: Actor, t: T = tEn): Promise<Kpi[]> {
  const { institutionId, role } = actor;
  const [attendanceMissing, applications, applicationsOldestDays, approvalsOldestDays, overdue, approvals, smsFailed, taskOffers, followUp, myDue, goals, board] = await Promise.all([
    can(role, "attendance:submit") ? sectionsMissingAttendance(actor, todayInDhaka()).then((m: Array<{ id: string; label: string }>) => m) : undefined,
    can(role, "admissions:write") ? Application.countDocuments({ institutionId, status: "APPLIED" }) : undefined,
    can(role, "admissions:write") ? oldestApplied(institutionId) : undefined,
    can(role, "exams:approve") ? oldestSubmittedSheet(institutionId) : undefined,
    can(role, "fees:read") ? overdueInvoiceCount(actor) : undefined,
    can(role, "exams:approve") ? MarkSheet.countDocuments({ institutionId, status: "SUBMITTED" }) : undefined,
    can(role, "notices:send") ? NotificationJob.countDocuments({ institutionId, status: { $in: ["FAILED", "UNCERTAIN"] }, createdAt: { $gte: new Date(Date.now() - 7 * 86_400_000) } }) : undefined,
    can(role, "tasks:work") ? pendingOfferCount(actor) : undefined,
    can(role, "tasks:manage") ? followUpCounts(actor) : undefined,
    can(role, "tasks:work") ? myDueCount(actor) : undefined,
    can(role, "goals:own") ? weekGoalSummary(actor) : undefined,
    can(role, "plans:work") ? boardCount(actor) : undefined,
  ]);
  return buildKpis(role, { attendanceMissing, applications, applicationsOldestDays, approvalsOldestDays, overdue, approvals, smsFailed, taskOffers, followUp, myDue, goals, board }, t);
}
