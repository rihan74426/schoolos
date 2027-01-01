import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SETTINGS_CATEGORIES } from "@/lib/settings-areas";

// The category page loads data only for the sections it shows. If a section id is added or renamed, its data loader
// must follow, so every id used in the page has to be a real section and every real section has to be drawn.
const src = readFileSync(new URL("../app/admin/settings/settings-category.tsx", import.meta.url), "utf8");
const known = new Set(SETTINGS_CATEGORIES.flatMap((c) => [...c.sections] as string[]));

describe("settings categories load only what they show", () => {
  it("every section id used by the page exists in a category", () => {
    const used = new Set([...src.matchAll(/show\("([a-z-]+)"\)/g)].map((m) => m[1]));
    for (const m of src.matchAll(/needs\(([^)]*)\)/g)) for (const id of m[1].match(/"([a-z-]+)"/g) ?? []) used.add(id.replaceAll('"', ""));
    for (const id of used) expect(known.has(id), id).toBe(true);
  });
  it("every section of every category is drawn by the page", () => {
    for (const id of known) expect(src.includes(`show("${id}")`), id).toBe(true);
  });
  it("staff invitations are read only on the category that shows them", () => {
    expect(src).toContain('canInvite && show("staff") ? listPendingInvitations');
  });
});
