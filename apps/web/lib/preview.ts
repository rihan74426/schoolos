import { can } from "@schoolos/core";
import { AREAS, buildNav, type NavGroup } from "@/lib/admin-nav";
import { priorityActions } from "@/lib/home";
import type { T } from "@/lib/t";

import { SAMPLE_KPI_DATA, buildKpis, type Kpi } from "@/lib/kpis";

export type PreviewModel = { nav: NavGroup[]; hidden: string[]; actions: Array<{ href: string; label: string }>; kpis: Kpi[] };

/**
 * What a role's workspace looks like, built from the permission matrix alone: no school records are read (the home tiles use made-up numbers from `SAMPLE_KPI_DATA`), so there is
 * nothing private to leak and nothing to change. `hidden` lists menu items the viewer has but this role lacks.
 */
export function previewModel(viewerRole: string, targetRole: string, t: T): PreviewModel {
  const label = (key: string) => t(key);
  const nav = buildNav((p) => can(targetRole, p), label);
  const seen = new Set(nav.flatMap((g) => g.items.map((i) => i.href)));
  const hidden = AREAS.flatMap((a) => a.items)
    .filter((i) => (!i.permission || can(viewerRole, i.permission)) && !seen.has(i.href))
    .map((i) => t(i.labelKey));
  const kpis = buildKpis(targetRole, SAMPLE_KPI_DATA, t);
  return { nav, hidden, actions: priorityActions(kpis, (p) => can(targetRole, p), 4, t), kpis };
}
