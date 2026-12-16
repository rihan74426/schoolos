import type { Kpi } from "@/server/dashboard";
import { tEn, type T } from "@/lib/t";

/** Things to do, ordered by how often a school office needs them. Each shows only if the role may use the page. */
const ACTIONS = [
  { key: "actAttendance", href: "/admin/academics/attendance", permission: "attendance:submit" },
  { key: "actNotice", href: "/admin/communications/notices", permission: "notices:send" },
  { key: "actStudent", href: "/admin/students", permission: "student:read" },
  { key: "actMarks", href: "/admin/exams", permission: "exams:enter" },
  { key: "actFees", href: "/admin/finance/fees", permission: "fees:write" },
  { key: "actAdmissions", href: "/admin/admissions", permission: "admissions:write" },
];

export function quickActions(allowed: (permission: string) => boolean, max = 4, t: T = tEn) {
  return ACTIONS.filter((a) => allowed(a.permission)).slice(0, max).map((a) => ({ href: a.href, label: t(a.key) }));
}

/** Warnings and errors lead; healthy tiles drop to a quiet second row. */
export function splitKpis(kpis: Kpi[]) {
  return { attention: kpis.filter((k) => k.tone === "warn" || k.tone === "err"), calm: kpis.filter((k) => k.tone !== "warn" && k.tone !== "err") };
}
