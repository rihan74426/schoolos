import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { legalCopy, legalUi, type LegalKey } from "@/lib/legal-copy";

const KEYS = Object.keys(legalCopy.en) as LegalKey[];

describe("public trust pages", () => {
  it("English and Bangla cover the same pages with the same number of sections", () => {
    expect(Object.keys(legalCopy.bn).sort()).toEqual([...KEYS].sort());
    for (const k of KEYS) {
      expect(legalCopy.bn[k].sections.length).toBe(legalCopy.en[k].sections.length);
      for (const [h, p] of [...legalCopy.en[k].sections, ...legalCopy.bn[k].sections]) expect(h.length * p.length).toBeGreaterThan(0);
    }
  });
  it("footer has a label for every page and the draft notice says real data waits for the review", () => {
    for (const l of ["en", "bn"] as const) for (const k of KEYS) expect(legalUi[l].footer[k]).toBeTruthy();
    expect(legalUi.en.draft).toMatch(/lawyer/);
    expect(legalUi.en.draft).toMatch(/real student data/);
  });
  it("every page is reachable without signing in", () => {
    const proxy = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");
    for (const k of KEYS) expect(proxy).toContain(`"/${k}"`);
  });
});
