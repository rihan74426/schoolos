import { describe, expect, it } from "vitest";
import { can } from "@schoolos/core";
import { locales } from "@schoolos/i18n";
import { AREAS, buildNav } from "@/lib/admin-nav";

const nav = (role: string) => buildNav((p) => can(role, p), (k) => locales.en[k as keyof typeof locales.en]);

describe("admin navigation", () => {
  it("every label exists in every language", () => {
    for (const a of AREAS) for (const k of [a.labelKey, ...a.items.map((i) => i.labelKey)]) for (const l of Object.values(locales)) expect(l[k as keyof typeof locales.en], k).toBeTruthy();
  });
  it("owner sees every area; no destination appears twice", () => {
    const g = nav("OWNER");
    expect(g.map((x) => x.id)).toEqual(["home", "people", "academic", "finance", "communication", "institution"]);
    const hrefs = g.flatMap((x) => x.items.map((i) => i.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
  it("a teacher sees no finance, communication or admissions, and no empty area", () => {
    const g = nav("TEACHER");
    expect(g.map((x) => x.id)).not.toContain("finance");
    expect(g.map((x) => x.id)).not.toContain("communication");
    expect(g.flatMap((x) => x.items.map((i) => i.href))).not.toContain("/admin/admissions");
    for (const x of g) expect(x.items.length).toBeGreaterThan(0);
  });
  it("accounts sees fees but not exams", () => {
    const hrefs = nav("ACCOUNTS").flatMap((x) => x.items.map((i) => i.href));
    expect(hrefs).toContain("/admin/finance/fees");
    expect(hrefs).not.toContain("/admin/exams");
  });
});
