import { describe, expect, it } from "vitest";
import { findCategory, SETTINGS_CATEGORIES } from "@/lib/settings-areas";
import { setupProgress } from "@schoolos/core";

describe("settings categories", () => {
  it("every section lives in exactly one category", () => {
    const all = SETTINGS_CATEGORIES.flatMap((c) => c.sections);
    expect(all.sort()).toEqual(["branding", "classes", "grading", "public-form", "rules", "staff", "subjects", "teaching", "years"]);
  });
  it("unknown slugs are not found", () => {
    expect(findCategory("academics")?.title).toBe("Classes and subjects");
    expect(findCategory("nope")).toBeUndefined();
    expect(findCategory("__proto__")).toBeUndefined();
  });
  it("setup steps point at a real category and section", () => {
    const steps = setupProgress({}).steps;
    for (const s of steps.filter((x: { href: string }) => x.href.startsWith("/admin/settings"))) {
      const [path, hash] = s.href.split("#");
      const cat = findCategory(path.split("/").pop() ?? "");
      expect(cat, s.href).toBeTruthy();
      expect((cat?.sections as readonly string[]).includes(hash ?? ""), s.href).toBe(true);
    }
  });
});
