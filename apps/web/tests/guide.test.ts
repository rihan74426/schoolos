import { describe, expect, it } from "vitest";
import { can } from "@schoolos/core";
import { locales } from "@schoolos/i18n";
import { GUIDES, guidesFor } from "@/lib/guide";

describe("how-to guides", () => {
  it("every guide has a title and every step in English, Bangla and Arabic", () => {
    for (const loc of ["en", "bn", "ar"] as const) {
      const m = locales[loc] as Record<string, string>;
      for (const g of GUIDES) {
        expect(m[`guide_${g.id}_title`], `${loc} ${g.id} title`).toBeTruthy();
        for (let i = 1; i <= g.steps; i++) expect(m[`guide_${g.id}_s${i}`], `${loc} ${g.id} s${i}`).toBeTruthy();
        expect(m[`guide_${g.id}_s${g.steps + 1}`], `${loc} ${g.id} has a stray step`).toBeUndefined();
      }
    }
  });
  it("guides use real permissions and link to admin pages", () => {
    for (const g of GUIDES) {
      expect(can("OWNER", g.permission), g.permission).toBe(true);
      expect(g.href.startsWith("/admin/")).toBe(true);
    }
  });
  it("a role only sees the guides it can act on", () => {
    const ids = (role: string) => guidesFor((p) => can(role, p)).map((g) => g.id);
    expect(ids("TEACHER")).toEqual(expect.arrayContaining(["attendance", "paper"]));
    expect(ids("TEACHER")).not.toContain("payment");
    expect(ids("ACCOUNTS")).toEqual(["payment"]);
    expect(ids("GUARDIAN")).toEqual([]);
  });
});
