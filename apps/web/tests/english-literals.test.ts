import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Visible text goes through the shared EN/BN/AR translations. This finds hard-coded English
 * in JSX text and in common text props. Files not migrated yet are listed in NOT_MIGRATED;
 * delete a file from the list when it is done. New files must not add English literals.
 */
const NOT_MIGRATED: string[] = [
  "app/admin/academics/attendance/page.tsx",
  "app/admin/academics/attendance/page.tsx",
  "app/admin/academics/grading/page.tsx",
  "app/admin/academics/grading/page.tsx",
  "app/admin/academics/schedule/page.tsx",
  "app/admin/academics/schedule/page.tsx",
  "app/admin/academics/syllabus/page.tsx",
  "app/admin/academics/syllabus/page.tsx",
  "app/admin/admissions/page.tsx",
  "app/admin/admissions/page.tsx",
  "app/admin/campuses/page.tsx",
  "app/admin/campuses/page.tsx",
  "app/admin/communications/log/page.tsx",
  "app/admin/communications/log/page.tsx",
  "app/admin/communications/notices/page.tsx",
  "app/admin/communications/notices/page.tsx",
  "app/admin/communications/page.tsx",
  "app/admin/communications/page.tsx",
  "app/admin/departments/page.tsx",
  "app/admin/departments/page.tsx",
  "app/admin/error.tsx",
  "app/admin/error.tsx",
  "app/admin/exams/[examId]/admit-list/admit-list-form.tsx",
  "app/admin/exams/[examId]/admit-list/admit-list-form.tsx",
  "app/admin/exams/[examId]/admit-list/page.tsx",
  "app/admin/exams/[examId]/admit-list/page.tsx",
  "app/admin/exams/[examId]/page.tsx",
  "app/admin/exams/[examId]/page.tsx",
  "app/admin/exams/[examId]/report/[studentId]/page.tsx",
  "app/admin/exams/[examId]/report/[studentId]/page.tsx",
  "app/admin/exams/[examId]/results/page.tsx",
  "app/admin/exams/[examId]/results/page.tsx",
  "app/admin/exams/[examId]/seating/page.tsx",
  "app/admin/exams/[examId]/seating/page.tsx",
  "app/admin/exams/approvals/page.tsx",
  "app/admin/exams/approvals/page.tsx",
  "app/admin/exams/page.tsx",
  "app/admin/exams/page.tsx",
  "app/admin/exams/sheets/[assessmentId]/page.tsx",
  "app/admin/exams/sheets/[assessmentId]/page.tsx",
  "app/admin/finance/fees/invoices/[invoiceId]/page.tsx",
  "app/admin/finance/fees/invoices/[invoiceId]/page.tsx",
  "app/admin/finance/fees/invoices/page.tsx",
  "app/admin/finance/fees/invoices/page.tsx",
  "app/admin/finance/fees/page.tsx",
  "app/admin/finance/fees/page.tsx",
  "app/admin/finance/fees/plans/page.tsx",
  "app/admin/finance/fees/plans/page.tsx",
  "app/admin/finance/fees/receipts/[paymentId]/page.tsx",
  "app/admin/finance/fees/receipts/[paymentId]/page.tsx",
  "app/admin/finance/fees/students/[studentId]/page.tsx",
  "app/admin/finance/fees/students/[studentId]/page.tsx",
  "app/admin/goals/page.tsx",
  "app/admin/goals/page.tsx",
  "app/admin/hifz/[studentId]/page.tsx",
  "app/admin/hifz/[studentId]/page.tsx",
  "app/admin/hifz/page.tsx",
  "app/admin/hifz/page.tsx",
  "app/admin/hostel/page.tsx",
  "app/admin/hostel/page.tsx",
  "app/admin/loading.tsx",
  "app/admin/loading.tsx",
  "app/admin/not-found.tsx",
  "app/admin/not-found.tsx",
  "app/admin/papers/[paperId]/page.tsx",
  "app/admin/papers/[paperId]/page.tsx",
  "app/admin/papers/bank/page.tsx",
  "app/admin/papers/bank/page.tsx",
  "app/admin/papers/page.tsx",
  "app/admin/papers/page.tsx",
  "app/admin/plans/[planId]/page.tsx",
  "app/admin/plans/[planId]/page.tsx",
  "app/admin/plans/page.tsx",
  "app/admin/plans/page.tsx",
  "app/admin/promotion/[sectionId]/page.tsx",
  "app/admin/promotion/[sectionId]/page.tsx",
  "app/admin/promotion/page.tsx",
  "app/admin/promotion/page.tsx",
  "app/admin/reports/page.tsx",
  "app/admin/reports/page.tsx",
  "app/admin/select-school/page.tsx",
  "app/admin/select-school/page.tsx",
  "app/admin/settings/page.tsx",
  "app/admin/settings/page.tsx",
  "app/admin/settings/settings-category.tsx",
  "app/admin/settings/settings-category.tsx",
  "app/admin/students/import/page.tsx",
  "app/admin/students/import/page.tsx",
  "app/admin/welcome/page.tsx",
  "app/admin/welcome/page.tsx",
  "app/apply/[slug]/page.tsx",
  "app/apply/[slug]/page.tsx",
  "app/join/[token]/page.tsx",
  "app/join/[token]/page.tsx",
  "app/offline/page.tsx",
  "app/offline/page.tsx",
  "app/onboarding/onboarding-form.tsx",
  "app/onboarding/onboarding-form.tsx",
  "app/onboarding/page.tsx",
  "app/onboarding/page.tsx",
  "app/page.tsx",
  "app/page.tsx",
  "components/admin/action-form.tsx",
  "components/admin/action-form.tsx",
  "components/admin/coming-soon.tsx",
  "components/admin/coming-soon.tsx",
  "components/admin/import-client.tsx",
  "components/admin/import-client.tsx",
  "components/admin/invite-form.tsx",
  "components/admin/invite-form.tsx",
  "components/admin/marks-entry.tsx",
  "components/admin/marks-entry.tsx",
  "components/admin/notice-composer.tsx",
  "components/admin/notice-composer.tsx",
  "components/admin/offline-sync.tsx",
  "components/admin/offline-sync.tsx",
  "components/admin/pager.tsx",
  "components/admin/pager.tsx",
  "components/admin/paper-editor.tsx",
  "components/admin/paper-editor.tsx",
  "components/admin/roster-client.tsx",
  "components/admin/roster-client.tsx",
  "components/admin/session-buttons.tsx",
  "components/admin/session-buttons.tsx",
  "components/admin/uncertain-buttons.tsx",
  "components/admin/uncertain-buttons.tsx",
  "components/brand-mark.tsx",
  "components/brand-mark.tsx",
  "components/pwa-register.tsx",
  "components/pwa-register.tsx",
];

const JSX_TEXT = />\s*([A-Z][A-Za-z][A-Za-z0-9 ,.'’!?:\-—/()&·→←…]{2,})\s*</g;
const TEXT_PROP = /\b(?:title|placeholder|label|description|aria-label|alt|emptyText|submitLabel)="([A-Za-z][^"]{2,})"/g;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === "node_modules" ? [] : files(full);
    return full.endsWith(".tsx") ? [full] : [];
  });
}

export function englishLiterals(source: string): string[] {
  const found: string[] = [];
  for (const m of source.matchAll(JSX_TEXT)) found.push(m[1].trim());
  for (const m of source.matchAll(TEXT_PROP)) found.push(m[1]);
  return found;
}

describe("English text goes through translations", () => {
  it("finds literals in a sample", () => {
    expect(englishLiterals('<p>Your role cannot view students.</p>')).toEqual(["Your role cannot view students."]);
    expect(englishLiterals('<Input placeholder="Name or ID" />')).toEqual(["Name or ID"]);
    expect(englishLiterals('<p>{t("key")}</p>')).toEqual([]);
  });

  it("has no new hard-coded English outside the not-migrated list", () => {
    const root = join(__dirname, "..");
    const bad: string[] = [];
    for (const dir of ["app", "components"]) {
      for (const file of files(join(root, dir))) {
        const rel = file.slice(root.length + 1).replaceAll("\\", "/");
        if (NOT_MIGRATED.includes(rel)) continue;
        const hits = englishLiterals(readFileSync(file, "utf8"));
        if (hits.length) bad.push(`${rel}: ${hits.slice(0, 2).join(" | ")}`);
      }
    }
    expect(bad, `Move these strings to @schoolos/i18n and use t():\n${bad.join("\n")}`).toEqual([]);
  });
});
