import { describe, expect, it } from "vitest";
import { can } from "@schoolos/core";
import { quickActions, splitKpis } from "@/lib/home";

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
});
