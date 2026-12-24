import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Visible text goes through the shared translations (`@schoolos/i18n`, en/bn/ar) so every language shows it.
// No page may hold Bengali written straight into it. The taka sign ৳ (U+09F3) is a currency symbol, not text, and is allowed.
// Exempt: pages that only name the language "বাংলা" or quote Bangla CSV headings, which is correct in every locale.
const EXEMPT = new Set([
  "app/admin/academics/syllabus/page.tsx",
  "app/admin/communications/page.tsx",
  "app/admin/exams/[examId]/admit-list/page.tsx",
  "app/offline/page.tsx",
  "app/onboarding/onboarding-form.tsx",
  "app/page.tsx",
  "app/roles/page.tsx",
  "components/admin/notice-composer.tsx",
  "components/language-switch.tsx",
]);
const BENGALI_TEXT = /[\u0980-\u09F2\u09F4-\u09FF]/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("Bengali written straight into pages", () => {
  const root = join(__dirname, "..");
  const withBengali = ["app", "components"].flatMap((d) => files(join(root, d))).map((f) => relative(root, f).replaceAll("\\", "/")).filter((f) => BENGALI_TEXT.test(readFileSync(join(root, f), "utf8")));
  it("no page has hard-coded Bengali text", () => {
    expect(withBengali.filter((f) => !EXEMPT.has(f))).toEqual([]);
  });
  it("the exempt list has no stale entries", () => {
    expect([...EXEMPT].filter((f) => !withBengali.includes(f))).toEqual([]);
  });
});
