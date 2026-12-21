import "server-only";
import { can } from "@schoolos/core";
import { Application, MarkSheet, NotificationJob } from "@schoolos/db";
import type { Actor } from "./auth";
import { sectionsMissingAttendance } from "./attendance";
import { todayInDhaka } from "./dates";
import { collectionSummary } from "./invoices";
import { weekGoalSummary } from "./goals";
import { boardCount } from "./plans";
import { followUpCounts, myDueCount, pendingOfferCount } from "./tasks";
import { applicationsKpi, buildKpis, type Kpi } from "@/lib/kpis";
import { tEn, type T } from "@/lib/t";

export type { Kpi } from "@/lib/kpis";

/** New applications nobody has looked at yet (public form or staff entered). Counts APPLIED only: once staff shortlist or decide, it leaves the tile. */
export async function admissionsTile(actor: Actor, t: T = tEn): Promise<Kpi | null> {
  if (!can(actor.role, "admissions:write")) return null;
  return applicationsKpi(await Application.countDocuments({ institutionId: actor.institutionId, status: "APPLIED" }), t);
}

/** Role-aware headline numbers. Each query runs only if the role may open the page behind it; `buildKpis` makes the tiles. */
export async function getKpis(actor: Actor, t: T = tEn): Promise<Kpi[]> {
  const { institutionId, role } = actor;
  const [attendanceMissing, applications, overdue, approvals, smsFailed, taskOffers, followUp, myDue, goals, board] = await Promise.all([
    can(role, "attendance:submit") ? sectionsMissingAttendance(actor, todayInDhaka()).then((m: Array<{ id: string; label: string }>) => m) : undefined,
    can(role, "admissions:write") ? Application.countDocuments({ institutionId, status: "APPLIED" }) : undefined,
    can(role, "fees:read") ? collectionSummary(actor).then((c) => c.overdueCount) : undefined,
    can(role, "exams:approve") ? MarkSheet.countDocuments({ institutionId, status: "SUBMITTED" }) : undefined,
    can(role, "notices:send") ? NotificationJob.countDocuments({ institutionId, status: { $in: ["FAILED", "UNCERTAIN"] }, createdAt: { $gte: new Date(Date.now() - 7 * 86_400_000) } }) : undefined,
    can(role, "tasks:work") ? pendingOfferCount(actor) : undefined,
    can(role, "tasks:manage") ? followUpCounts(actor) : undefined,
    can(role, "tasks:work") ? myDueCount(actor) : undefined,
    can(role, "goals:own") ? weekGoalSummary(actor) : undefined,
    can(role, "plans:work") ? boardCount(actor) : undefined,
  ]);
  return buildKpis(role, { attendanceMissing, applications, overdue, approvals, smsFailed, taskOffers, followUp, myDue, goals, board }, t);
}
