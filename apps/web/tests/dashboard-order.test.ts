import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DashboardView } from "@/components/admin/dashboard-view";
import { tEn } from "@/lib/t";

const kpis = [{ key: "overdue", label: "Overdue", value: "3", hint: "x", href: "/admin/finance/fees", tone: "err" as const }];
const steps = ["a", "b", "c", "d"].map((key, i) => ({ key, href: `/admin/setup#${key}`, done: i < 1 }));
const view = (progress: { completed: number; total: number; next: { key: string; href: string } | null; steps: typeof steps }) => renderToStaticMarkup(createElement(DashboardView, { t: tEn, kpis, actions: [], progress }));
const html = (completed: number) => view({ completed, total: 4, next: { key: "a", href: "/admin/setup" }, steps });

describe("dashboard order", () => {
  it("a new school sees setup before the daily numbers", () => {
    const h = html(1);
    expect(h.indexOf(tEn("gettingStarted"))).toBeGreaterThan(-1);
    expect(h.indexOf(tEn("gettingStarted"))).toBeLessThan(h.indexOf(tEn("needsAttention")));
  });
  it("once half the steps are done the daily numbers come first, setup still shown", () => {
    const h = html(2);
    expect(h.indexOf(tEn("needsAttention"))).toBeLessThan(h.indexOf(tEn("gettingStarted")));
  });
  it("no setup card when setup is finished", () => {
    const h = view({ completed: 4, total: 4, next: null, steps });
    expect(h).not.toContain(tEn("gettingStarted"));
  });
});
