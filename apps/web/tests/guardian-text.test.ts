import { describe, expect, it } from "vitest";
import { locales } from "@schoolos/i18n";

const en = locales.en as Record<string, string>;
const gKeys = Object.keys(en).filter((k) => /^g[A-Z]/.test(k));
const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

describe("guardian portal text", () => {
  it("has every key in en, bn and ar, none empty", () => {
    expect(gKeys.length).toBeGreaterThan(50);
    for (const [name, l] of Object.entries(locales)) for (const k of gKeys) expect((l as Record<string, string>)[k], `${name}.${k}`).toBeTruthy();
  });
  it("keeps the same placeholders in each language", () => {
    for (const l of [locales.bn, locales.ar] as Array<Record<string, string>>) for (const k of gKeys) expect(ph(l[k]), k).toBe(ph(en[k]));
  });
  it("covers every status, rating and weekday the pages can show", () => {
    for (const s of ["ACTIVE", "WITHDRAWN", "ALUMNI", "SUSPENDED"]) expect(en[`gStatus_${s}`], s).toBeTruthy();
    for (const r of ["EXCELLENT", "GOOD", "FAIR", "WEAK"]) expect(en[`gRating_${r}`], r).toBeTruthy();
    for (let d = 0; d < 7; d++) expect(en[`gWeekday${d}`], `weekday ${d}`).toBeTruthy();
  });
  it("leading space in the continuation phrases is kept in every language", () => {
    for (const l of Object.values(locales) as Array<Record<string, string>>) { expect(l.gNoPhone.startsWith(" ")).toBe(true); expect(l.gHifzLatest.startsWith(" ")).toBe(true); }
  });
});
