import { describe, expect, it } from "vitest";
import { invoiceStatusLabel, methodLabel } from "@/lib/fee-text";
import { makeT } from "@/lib/t";
import { locales } from "@schoolos/i18n";

describe("fee text", () => {
  for (const lang of ["en", "bn", "ar"] as const) {
    const t = makeT(locales[lang] as Record<string, string>);
    it(`${lang}: every method and status has its own text, unknown methods print as they are`, () => {
      for (const m of ["CASH", "BANK", "BKASH", "NAGAD", "OTHER"]) expect(methodLabel(t, m)).not.toMatch(/^fee/);
      expect(methodLabel(t, "CHEQUE")).toBe("CHEQUE");
      const labels = [invoiceStatusLabel(t, "VOID", false), invoiceStatusLabel(t, "PAID", false), invoiceStatusLabel(t, "OPEN", true), invoiceStatusLabel(t, "OPEN", false)];
      expect(new Set(labels).size).toBe(4);
    });
    it(`${lang}: late-fee sentences fill every placeholder`, () => {
      for (const [k, v] of [["feeLateFlat", { amount: "X1" }], ["feeLateFlatGrace", { amount: "X1", n: 3 }], ["feeLatePct", { percent: 2, cap: 50 }], ["feeLatePctGrace", { percent: 2, cap: 50, n: 3 }]] as const) {
        expect(t(k, v)).not.toMatch(/\{\w+\}/);
      }
    });
  }
});
