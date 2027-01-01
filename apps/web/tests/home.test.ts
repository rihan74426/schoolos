import { describe, expect, it } from "vitest";
import { can } from "@schoolos/core";
import { priorityActions, quickActions, splitKpis } from "@/lib/home";

const kpi = (key: string, tone: "ok" | "warn" | "err" | "brand") => ({ key, label: key, value: "1", hint: "", href: "/", tone });

describe("home screen helpers", () => {
  it("puts warn and err first, keeps the rest", () => {
    const r = splitKpis([kpi("a", "ok"), kpi("b", "warn"), kpi("c", "err"), kpi("d", "brand")]);
    expect(r.attention.map((k) => k.key)).toEqual(["b", "c"]);
    expect(r.calm.map((k) => k.key)).toEqual(["a", "d"]);
  });
  it("shows only actions the role may use, at most four", () => {
    expect(quickActions((p) => can("OWNER", p)).length).toBe(4);
    const accounts = quickActions((p) => can("ACCOUNTS", p)).map((a) => a.label);
    expect(accounts).toContain("Collect fees");
    expect(accounts).not.toContain("Enter marks");
    expect(quickActions((p) => can("GUARDIAN", p))).toEqual([]);
  });
  it("puts what needs attention first (errors before warnings), then fills with the usual shortcuts, no duplicates", () => {
    const tile = (key: string, tone: "ok" | "warn" | "err", href: string) => ({ ...kpi(key, tone), href });
    const kpis = [tile("attendance", "warn", "/admin/academics/attendance"), tile("sms", "err", "/admin/communications"), tile("overdue", "ok", "/admin/finance/fees?overdue=1"), tile("weekGoals", "warn", "/admin/goals")];
    const out = priorityActions(kpis, (p) => can("OWNER", p), 4);
    expect(out.map((a) => a.href).slice(0, 2)).toEqual(["/admin/communications", "/admin/academics/attendance"]); // the error first, the warning next; ok and unmapped tiles are skipped
    expect(new Set(out.map((a) => a.href)).size).toBe(out.length);
    expect(out.length).toBe(4);
  });
  it("with nothing urgent it equals the usual shortcuts; a role with no tiles and no rights gets nothing", () => {
    expect(priorityActions([kpi("attendance", "ok")], (p) => can("OWNER", p), 4)).toEqual(quickActions((p) => can("OWNER", p), 4));
    expect(priorityActions([], (p) => can("GUARDIAN", p))).toEqual([]);
  });
});
