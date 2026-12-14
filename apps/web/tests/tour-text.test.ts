import { describe, expect, it } from "vitest";
import { tourStops } from "@schoolos/core";
import { locales } from "@schoolos/i18n";
import { fill, tourText } from "@/lib/tour-text";

const AREAS = ["home", "people", "academic", "finance", "communication", "institution"];
const ROLES = ["OWNER", "ADMIN", "TEACHER", "ACCOUNTS"];
const en = locales.en as Record<string, string>;
const tourKeys = Object.keys(en).filter((k) => k.startsWith("tour"));

describe("tour text in every language", () => {
  it("has every tour key in en, bn and ar, none empty", () => {
    expect(tourKeys.length).toBeGreaterThan(30);
    for (const [name, l] of Object.entries(locales)) for (const k of tourKeys) expect((l as Record<string, string>)[k], `${name}.${k}`).toBeTruthy();
  });

  it("keeps the same placeholders in each language", () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const l of [locales.bn, locales.ar] as Array<Record<string, string>>) for (const k of tourKeys) expect(ph(l[k]), k).toBe(ph(en[k]));
  });

  it("has a title, body and role note key for every stop core can produce", () => {
    for (const role of ROLES) for (const s of tourStops(role, AREAS) as Array<{ id: string; note?: string }>) {
      expect(en[`tourStop_${s.id}_title`], s.id).toBeTruthy();
      expect(en[`tourStop_${s.id}_body`], s.id).toBeTruthy();
      if (s.note) expect(en[`tourNote_${role}_${s.id}`], `${role}.${s.id}`).toBeTruthy();
    }
  });

  it("english keys match the core text, so en and the fallback never drift", () => {
    for (const role of ROLES) for (const s of tourStops(role, AREAS) as Array<{ id: string; title: string; body: string; note?: string }>) {
      expect(tourText(en, role, s)).toMatchObject({ title: s.title, body: s.body });
    }
  });

  it("joins the role note in the chosen language", () => {
    const teacher = (tourStops("TEACHER", ["academic"]) as Array<{ id: string; title: string; body: string; note?: string }>).find((s) => s.id === "academic")!;
    const bn = tourText(locales.bn as Record<string, string>, "TEACHER", teacher);
    expect(bn.body).toContain((locales.bn as Record<string, string>).tourNote_TEACHER_academic);
    expect(bn.body).not.toMatch(/assigned/);
    const owner = (tourStops("OWNER", ["academic"]) as Array<{ id: string; title: string; body: string; note?: string }>).find((s) => s.id === "academic")!;
    expect(tourText(locales.ar as Record<string, string>, "OWNER", owner).body).toBe((locales.ar as Record<string, string>).tourStop_academic_body);
  });

  it("falls back to the english core text when a key is missing", () => {
    const stop = { id: "home", title: "Home: x", body: "Body x" };
    expect(tourText({}, "OWNER", stop)).toEqual({ id: "home", title: "Home: x", body: "Body x" });
    expect(tourText({ tourStop_home_title: "T" }, "OWNER", stop)).toEqual({ id: "home", title: "T", body: "Body x" });
  });

  it("fills step placeholders", () => {
    expect(fill((locales.bn as Record<string, string>).tourStepOf, { n: 2, total: 7 })).toBe("7-এর মধ্যে 2");
    expect(fill("{n} of {total}", { n: 1, total: 5 })).toBe("1 of 5");
  });
});
