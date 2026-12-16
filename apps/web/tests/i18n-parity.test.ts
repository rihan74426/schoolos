import { describe, expect, it } from "vitest";
import { locales } from "@schoolos/i18n";
import { makeT } from "@/lib/t";
import { ROLES } from "@schoolos/core";

const en = locales.en as Record<string, string>;
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

describe("dictionaries", () => {
  for (const lang of ["bn", "ar"] as const) {
    const d = locales[lang] as Record<string, string>;
    it(`${lang} has exactly the English keys, none empty`, () => {
      expect(Object.keys(d).sort()).toEqual(Object.keys(en).sort());
      expect(Object.entries(d).filter(([, v]) => !v.trim())).toEqual([]);
    });
    it(`${lang} keeps the same {placeholders}`, () => {
      expect(Object.keys(en).filter((k) => placeholders(en[k]!) !== placeholders(d[k]!))).toEqual([]);
    });
  }
  it("every role has a label in every language", () => {
    for (const lang of ["en", "bn", "ar"] as const) {
      const d = locales[lang] as Record<string, string>;
      expect(ROLES.filter((r: string) => !d[`role_${r}`])).toEqual([]);
    }
  });
  it("makeT fills values and falls back to English, then the key", () => {
    const t = makeT({ kpiAttendancePending: "{n}টি বাকি" });
    expect(t("kpiAttendancePending", { n: 3 })).toBe("3টি বাকি");
    expect(t("doNext")).toBe("Do next");
    expect(t("nope_key")).toBe("nope_key");
  });
});
