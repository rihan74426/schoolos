import "server-only";
import { can } from "@schoolos/core";
import { Application, MarkSheet, NotificationJob } from "@schoolos/db";
import type { Actor } from "./auth";
import { sectionsMissingAttendance } from "./attendance";
import { todayInDhaka } from "./dates";
import { collectionSummary } from "./invoices";

export type Kpi = { key: string; label: string; value: string; hint: string; href: string; tone: "ok" | "warn" | "err" | "brand" };

/** New applications nobody has looked at yet (public form or staff entered). Counts APPLIED only: once staff shortlist or decide, it leaves the tile. */
export async function admissionsTile(actor: Actor): Promise<Kpi | null> {
  if (!can(actor.role, "admissions:write")) return null;
  const n = await Application.countDocuments({ institutionId: actor.institutionId, status: "APPLIED" });
  return { key: "applications", label: "New applications", value: String(n), hint: n ? "Waiting for a first look" : "No new applications", href: "/admin/admissions?status=APPLIED", tone: n ? "warn" : "ok" };
}

/** Role-aware headline numbers. Each tile appears only if the role may open the page behind it. */
export async function getKpis(actor: Actor): Promise<Kpi[]> {
  const { institutionId, role } = actor;
  const tiles: Array<Promise<Kpi | null>> = [];

  if (can(role, "attendance:submit")) {
    tiles.push(sectionsMissingAttendance(actor, todayInDhaka()).then((missing) => ({
      key: "attendance", label: "Attendance today", value: missing.length ? `${missing.length} pending` : "All taken",
      hint: missing.length ? missing.slice(0, 2).map((s) => s.label).join(", ") : "Every section is marked", href: missing.length ? `/admin/academics/attendance?section=${missing[0].id}` : "/admin/academics/attendance",
      tone: missing.length ? "warn" : "ok",
    } as Kpi)));
  }
  tiles.push(admissionsTile(actor));
  if (can(role, "fees:read")) {
    tiles.push(collectionSummary(actor).then((s) => ({
      key: "overdue", label: "Overdue invoices", value: String(s.overdueCount), hint: s.overdueCount ? "Follow up with guardians" : "Nothing overdue",
      href: "/admin/finance/fees/invoices?status=OVERDUE", tone: s.overdueCount ? "err" : "ok",
    } as Kpi)));
  }
  if (can(role, "exams:approve")) {
    tiles.push(MarkSheet.countDocuments({ institutionId, status: "SUBMITTED" }).then((n: number) => ({
      key: "approvals", label: "Sheets to approve", value: String(n), hint: n ? "Waiting for review" : "Queue is clear", href: "/admin/exams/approvals", tone: n ? "warn" : "ok",
    } as Kpi)));
  }
  if (can(role, "notices:send")) {
    tiles.push(NotificationJob.countDocuments({ institutionId, status: { $in: ["FAILED", "UNCERTAIN"] }, createdAt: { $gte: new Date(Date.now() - 7 * 86_400_000) } }).then((n: number) => ({
      key: "sms", label: "SMS to check", value: String(n), hint: n ? "Failed or unsure in the last 7 days: open the delivery log" : "None in the last 7 days", href: "/admin/communications/log", tone: n ? "err" : "ok",
    } as Kpi)));
  }
  return (await Promise.all(tiles)).filter((k): k is Kpi => k !== null);
}
