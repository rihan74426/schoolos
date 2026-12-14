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

describe("old settings links", () => {
  it("every old section id maps to the page that holds it", async () => {
    const { SETTINGS_CATEGORIES, settingsLinkFor } = await import("@/lib/settings-areas");
    for (const c of SETTINGS_CATEGORIES) for (const s of c.sections) {
      expect(settingsLinkFor(`#${s}`)).toBe(`/admin/settings/${c.slug}#${s}`);
      expect(settingsLinkFor(s)).toBe(`/admin/settings/${c.slug}#${s}`);
    }
  });
  it("unknown or hostile hashes go nowhere", async () => {
    const { settingsLinkFor } = await import("@/lib/settings-areas");
    for (const h of ["", "#", "#nope", "#//evil.com", "#https://evil.com", "#years/../x", "#constructor", "#__proto__"]) expect(settingsLinkFor(h)).toBeNull();
  });
});
