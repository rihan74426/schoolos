import { can } from "@schoolos/core";
import type { T } from "@/lib/t";

export type Kpi = { key: string; label: string; value: string; hint: string; href: string; tone: "ok" | "warn" | "err" | "brand" };

/** The numbers behind the home tiles. A field is present only when the role may see that tile. */
export type KpiData = {
  attendanceMissing?: Array<{ id: string; label: string }>;
  applications?: number;
  applicationsOldestDays?: number; // age of the longest-waiting application, when there is one
  approvalsOldestDays?: number;
  overdue?: number;
  approvals?: number;
  smsFailed?: number;
  taskOffers?: number;
  followUp?: { unassigned: number; unanswered: number; overdue: number };
  myDue?: number;
  goals?: { total: number; done: number; prompt: "ASK" | "REMIND" | null } | null;
  board?: number;
};

/** "waiting for X" plus how long the oldest one has waited (only from a full day, so a fresh queue stays quiet). */
const withAge = (base: string, days: number | undefined, t: T) => (days && days >= 1 ? `${base} · ${t("kpiOldest", { n: days })}` : base);

export const applicationsKpi = (n: number, t: T, oldestDays?: number): Kpi => ({ key: "applications", label: t("kpiApplications"), value: String(n), hint: n ? withAge(t("kpiApplicationsWait"), oldestDays, t) : t("kpiApplicationsNone"), href: "/admin/admissions?status=APPLIED", tone: n ? "warn" : "ok" });

/**
 * Turns numbers into tiles. The real home page and the role preview both use this, so the preview can never show a tile
 * (or wording) that the real page would not. Pure: no database, no session.
 */
export function buildKpis(role: string, d: KpiData, t: T): Kpi[] {
  const out: Kpi[] = [];
  if (can(role, "attendance:submit") && d.attendanceMissing) {
    const missing = d.attendanceMissing;
    out.push({
      key: "attendance", label: t("kpiAttendance"), value: missing.length ? t("kpiAttendancePending", { n: missing.length }) : t("kpiAttendanceDone"),
      hint: missing.length ? missing.slice(0, 2).map((s) => s.label).join(", ") : t("kpiAttendanceDoneHint"), href: missing.length ? `/admin/academics/attendance?section=${missing[0].id}` : "/admin/academics/attendance",
      tone: missing.length ? "warn" : "ok",
    });
  }
  if (can(role, "admissions:write") && d.applications !== undefined) out.push(applicationsKpi(d.applications, t, d.applicationsOldestDays));
  if (can(role, "fees:read") && d.overdue !== undefined) {
    out.push({ key: "overdue", label: t("kpiOverdue"), value: String(d.overdue), hint: d.overdue ? t("kpiOverdueHint") : t("kpiOverdueNone"), href: "/admin/finance/fees/invoices?status=OVERDUE", tone: d.overdue ? "err" : "ok" });
  }
  if (can(role, "exams:approve") && d.approvals !== undefined) {
    out.push({ key: "approvals", label: t("kpiApprovals"), value: String(d.approvals), hint: d.approvals ? withAge(t("kpiApprovalsWait"), d.approvalsOldestDays, t) : t("kpiApprovalsNone"), href: "/admin/exams/approvals", tone: d.approvals ? "warn" : "ok" });
  }
  if (can(role, "notices:send") && d.smsFailed !== undefined) {
    out.push({ key: "sms", label: t("kpiSms"), value: String(d.smsFailed), hint: d.smsFailed ? t("kpiSmsHint") : t("kpiSmsNone"), href: "/admin/communications/log", tone: d.smsFailed ? "err" : "ok" });
  }
  if (can(role, "tasks:work") && d.taskOffers !== undefined) {
    out.push({ key: "taskOffers", label: t("kpiTaskOffers"), value: String(d.taskOffers), hint: d.taskOffers ? t("kpiTaskOffersHint") : t("kpiTaskOffersNone"), href: "/admin/tasks", tone: d.taskOffers ? "warn" : "ok" });
  }
  if (can(role, "tasks:manage") && d.followUp) {
    const c = d.followUp;
    const n = c.unassigned + c.unanswered + c.overdue;
    out.push({
      key: "taskFollowUp", label: t("kpiTaskFollow"), value: String(n),
      hint: n ? t("kpiTaskFollowHint", { u: c.unassigned, w: c.unanswered, o: c.overdue }) : t("kpiTaskFollowNone"),
      href: c.overdue ? "/admin/tasks?f=overdue" : c.unanswered ? "/admin/tasks?f=awaiting" : "/admin/tasks?f=unassigned", tone: c.overdue ? "err" : n ? "warn" : "ok",
    });
  }
  if (can(role, "tasks:work") && d.myDue !== undefined) {
    out.push({ key: "myTasksDue", label: t("kpiMyTasks"), value: String(d.myDue), hint: d.myDue ? t("kpiMyTasksHint") : t("kpiMyTasksNone"), href: "/admin/tasks", tone: d.myDue ? "warn" : "ok" });
  }
  if (can(role, "goals:own") && d.goals) {
    const g = d.goals;
    out.push({
      key: "weekGoals", label: t("kpiGoals"), value: g.total ? `${g.done}/${g.total}` : "—",
      hint: g.total ? t("kpiGoalsProgress", { done: g.done, total: g.total }) : g.prompt === "ASK" ? t("kpiGoalsAsk") : t("kpiGoalsNone"),
      href: "/admin/goals", tone: g.total ? (g.done === g.total ? "ok" : "brand") : g.prompt ? "warn" : "ok",
    });
  }
  if (can(role, "plans:work") && d.board !== undefined) {
    out.push({ key: "planBoard", label: t("kpiBoard"), value: String(d.board), hint: d.board ? t("kpiBoardHint") : t("kpiBoardNone"), href: "/admin/plans", tone: d.board ? "brand" : "ok" });
  }
  return out;
}

/** Made-up numbers for the role preview: a few tiles needing attention and a few calm, so both rows show. Never real data. */
export const SAMPLE_KPI_DATA: KpiData = {
  attendanceMissing: [{ id: "sample", label: "Class 5 A, Class 6 B" }, { id: "sample2", label: "" }],
  applications: 3, applicationsOldestDays: 4, overdue: 5, approvals: 1, smsFailed: 0, taskOffers: 1,
  followUp: { unassigned: 1, unanswered: 1, overdue: 0 }, myDue: 2, goals: { total: 4, done: 1, prompt: null }, board: 2,
};
