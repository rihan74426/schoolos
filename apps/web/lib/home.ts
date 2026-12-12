import type { Kpi } from "@/server/dashboard";

/** Things to do, ordered by how often a school office needs them. Each shows only if the role may use the page. */
const ACTIONS = [
  { label: "Take attendance", href: "/admin/academics/attendance", permission: "attendance:submit" },
  { label: "Send a notice", href: "/admin/communications/notices", permission: "notices:send" },
  { label: "Find a student", href: "/admin/students", permission: "student:read" },
  { label: "Enter marks", href: "/admin/exams", permission: "exams:enter" },
  { label: "Collect fees", href: "/admin/finance/fees", permission: "fees:write" },
  { label: "Review admissions", href: "/admin/admissions", permission: "admissions:write" },
];

export function quickActions(allowed: (permission: string) => boolean, max = 4) {
  return ACTIONS.filter((a) => allowed(a.permission)).slice(0, max);
}

/** Warnings and errors lead; healthy tiles drop to a quiet second row. */
export function splitKpis(kpis: Kpi[]) {
  return { attention: kpis.filter((k) => k.tone === "warn" || k.tone === "err"), calm: kpis.filter((k) => k.tone !== "warn" && k.tone !== "err") };
}
