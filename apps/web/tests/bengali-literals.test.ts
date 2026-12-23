import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// New visible text goes through the shared translations (`@schoolos/i18n`, en/bn/ar), so every language shows it.
// These files still hold Bengali written straight into the page (debt from the Bengali-only slices). The list may only
// shrink: move a page's text into the translations, then delete it here. Language names and the PDF/SMS text are exempt.
const LEGACY = new Set([
  "app/admin/academics/schedule/page.tsx",
  "app/admin/academics/syllabus/page.tsx",
  "app/admin/communications/page.tsx",
  "app/admin/exams/[examId]/admit-list/page.tsx",
  "app/admin/exams/[examId]/report/[studentId]/page.tsx",
  "app/admin/exams/[examId]/seating/page.tsx",
  "app/admin/finance/fees/invoices/[invoiceId]/page.tsx",
  "app/admin/finance/fees/students/[studentId]/page.tsx",
  "app/admin/goals/page.tsx",
  "app/admin/hifz/[studentId]/page.tsx",
  "app/admin/inbox/page.tsx",
  "app/admin/papers/[paperId]/page.tsx",
  "app/admin/rooms/[roomId]/schedule/page.tsx",
  "app/admin/settings/settings-category.tsx",
  "app/admin/students/[studentId]/page.tsx",
  "app/admin/students/page.tsx",
  "components/admin/notice-composer.tsx",
  "components/admin/room-card.tsx",
]);
const EXEMPT = new Set(["components/language-switch.tsx", "app/page.tsx", "app/roles/page.tsx", "app/offline/page.tsx", "app/onboarding/onboarding-form.tsx"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("Bengali written straight into pages", () => {
  const root = join(__dirname, "..");
  const withBengali = ["app", "components"].flatMap((d) => files(join(root, d))).map((f) => relative(root, f).replaceAll("\\", "/")).filter((f) => /[\u0980-\u09FF]/.test(readFileSync(join(root, f), "utf8")));
  it("no new page gets hard-coded Bengali", () => {
    expect(withBengali.filter((f) => !LEGACY.has(f) && !EXEMPT.has(f))).toEqual([]);
  });
  it("the legacy list has no stale entries", () => {
    expect([...LEGACY].filter((f) => !withBengali.includes(f))).toEqual([]);
  });
});
