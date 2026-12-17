import { can } from "@schoolos/core";
import { AREAS, buildNav, type NavGroup } from "@/lib/admin-nav";
import { quickActions } from "@/lib/home";
import type { T } from "@/lib/t";

/** Home tiles by the permission that unlocks them. Mirrors getKpis; sample values only. */
const TILES: Array<{ permission: string; labelKey: string; sample: string }> = [
  { permission: "attendance:submit", labelKey: "kpiAttendance", sample: "2" },
  { permission: "admissions:write", labelKey: "kpiApplications", sample: "3" },
  { permission: "fees:read", labelKey: "kpiOverdue", sample: "5" },
  { permission: "exams:approve", labelKey: "kpiApprovals", sample: "1" },
  { permission: "notices:send", labelKey: "kpiSms", sample: "0" },
  { permission: "tasks:work", labelKey: "kpiTaskOffers", sample: "1" },
];

export type PreviewModel = { nav: NavGroup[]; hidden: string[]; actions: Array<{ href: string; label: string }>; tiles: Array<{ label: string; sample: string }> };

/**
 * What a role's workspace looks like, built from the permission matrix alone: no school records are read, so there is
 * nothing private to leak and nothing to change. `hidden` lists menu items the viewer has but this role lacks.
 */
export function previewModel(viewerRole: string, targetRole: string, t: T): PreviewModel {
  const label = (key: string) => t(key);
  const nav = buildNav((p) => can(targetRole, p), label);
  const seen = new Set(nav.flatMap((g) => g.items.map((i) => i.href)));
  const hidden = AREAS.flatMap((a) => a.items)
    .filter((i) => (!i.permission || can(viewerRole, i.permission)) && !seen.has(i.href))
    .map((i) => t(i.labelKey));
  return {
    nav,
    hidden,
    actions: quickActions((p) => can(targetRole, p), 4, t),
    tiles: TILES.filter((x) => can(targetRole, x.permission)).map((x) => ({ label: t(x.labelKey), sample: x.sample })),
  };
}
