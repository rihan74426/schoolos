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
import { tEn, type T } from "@/lib/t";

export type Kpi = { key: string; label: string; value: string; hint: string; href: string; tone: "ok" | "warn" | "err" | "brand" };

/** New applications nobody has looked at yet (public form or staff entered). Counts APPLIED only: once staff shortlist or decide, it leaves the tile. */
export async function admissionsTile(actor: Actor, t: T = tEn): Promise<Kpi | null> {
  if (!can(actor.role, "admissions:write")) return null;
  const n = await Application.countDocuments({ institutionId: actor.institutionId, status: "APPLIED" });
  return { key: "applications", label: t("kpiApplications"), value: String(n), hint: n ? t("kpiApplicationsWait") : t("kpiApplicationsNone"), href: "/admin/admissions?status=APPLIED", tone: n ? "warn" : "ok" };
}

/** Role-aware headline numbers. Each tile appears only if the role may open the page behind it. */
export async function getKpis(actor: Actor, t: T = tEn): Promise<Kpi[]> {
  const { institutionId, role } = actor;
  const tiles: Array<Promise<Kpi | null>> = [];

  if (can(role, "attendance:submit")) {
    tiles.push(sectionsMissingAttendance(actor, todayInDhaka()).then((missing) => ({
      key: "attendance", label: t("kpiAttendance"), value: missing.length ? t("kpiAttendancePending", { n: missing.length }) : t("kpiAttendanceDone"),
      hint: missing.length ? missing.slice(0, 2).map((s) => s.label).join(", ") : t("kpiAttendanceDoneHint"), href: missing.length ? `/admin/academics/attendance?section=${missing[0].id}` : "/admin/academics/attendance",
      tone: missing.length ? "warn" : "ok",
    } as Kpi)));
  }
  tiles.push(admissionsTile(actor, t));
  if (can(role, "fees:read")) {
    tiles.push(collectionSummary(actor).then((s) => ({
      key: "overdue", label: t("kpiOverdue"), value: String(s.overdueCount), hint: s.overdueCount ? t("kpiOverdueHint") : t("kpiOverdueNone"),
      href: "/admin/finance/fees/invoices?status=OVERDUE", tone: s.overdueCount ? "err" : "ok",
    } as Kpi)));
  }
  if (can(role, "exams:approve")) {
    tiles.push(MarkSheet.countDocuments({ institutionId, status: "SUBMITTED" }).then((n: number) => ({
      key: "approvals", label: t("kpiApprovals"), value: String(n), hint: n ? t("kpiApprovalsWait") : t("kpiApprovalsNone"), href: "/admin/exams/approvals", tone: n ? "warn" : "ok",
    } as Kpi)));
  }
  if (can(role, "notices:send")) {
    tiles.push(NotificationJob.countDocuments({ institutionId, status: { $in: ["FAILED", "UNCERTAIN"] }, createdAt: { $gte: new Date(Date.now() - 7 * 86_400_000) } }).then((n: number) => ({
      key: "sms", label: t("kpiSms"), value: String(n), hint: n ? t("kpiSmsHint") : t("kpiSmsNone"), href: "/admin/communications/log", tone: n ? "err" : "ok",
    } as Kpi)));
  }
  if (can(role, "tasks:work")) {
    tiles.push(pendingOfferCount(actor).then((n) => ({
      key: "taskOffers", label: t("kpiTaskOffers"), value: String(n), hint: n ? t("kpiTaskOffersHint") : t("kpiTaskOffersNone"), href: "/admin/tasks", tone: n ? "warn" : "ok",
    } as Kpi)));
  }
  if (can(role, "tasks:manage")) {
    tiles.push(followUpCounts(actor).then((c) => {
      const n = c.unassigned + c.unanswered + c.overdue;
      return {
        key: "taskFollowUp", label: t("kpiTaskFollow"), value: String(n),
        hint: n ? t("kpiTaskFollowHint", { u: c.unassigned, w: c.unanswered, o: c.overdue }) : t("kpiTaskFollowNone"),
        href: c.overdue ? "/admin/tasks?f=overdue" : c.unanswered ? "/admin/tasks?f=awaiting" : "/admin/tasks?f=unassigned", tone: c.overdue ? "err" : n ? "warn" : "ok",
      } as Kpi;
    }));
  }
  if (can(role, "tasks:work")) {
    tiles.push(myDueCount(actor).then((n) => ({
      key: "myTasksDue", label: t("kpiMyTasks"), value: String(n), hint: n ? t("kpiMyTasksHint") : t("kpiMyTasksNone"), href: "/admin/tasks", tone: n ? "warn" : "ok",
    } as Kpi)));
  }
  if (can(role, "goals:own")) {
    tiles.push(weekGoalSummary(actor).then((g) => (g ? ({
      key: "weekGoals", label: t("kpiGoals"), value: g.total ? `${g.done}/${g.total}` : "—",
      hint: g.total ? t("kpiGoalsProgress", { done: g.done, total: g.total }) : g.prompt === "ASK" ? t("kpiGoalsAsk") : t("kpiGoalsNone"),
      href: "/admin/goals", tone: g.total ? (g.done === g.total ? "ok" : "brand") : g.prompt ? "warn" : "ok",
    } as Kpi) : null)));
  }
  if (can(role, "plans:work")) {
    tiles.push(boardCount(actor).then((n) => ({
      key: "planBoard", label: t("kpiBoard"), value: String(n), hint: n ? t("kpiBoardHint") : t("kpiBoardNone"), href: "/admin/plans", tone: n ? "brand" : "ok",
    } as Kpi)));
  }
  return (await Promise.all(tiles)).filter((k): k is Kpi => k !== null);
}
