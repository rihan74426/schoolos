import { describe, expect, it } from "vitest";
import { locales } from "@schoolos/i18n";
import { pickLocale } from "@/lib/locale-pick";
import { setLocalePrefAction } from "@/app/locale-actions";

const jar = (c: Record<string, string>) => (name: string) => c[name];

describe("which language a visitor sees", () => {
  it("their own choice beats the school default, which beats English", () => {
    expect(pickLocale(jar({ "schoolos-locale-pref": "ar", "schoolos-locale": "bn" }))).toBe("ar");
    expect(pickLocale(jar({ "schoolos-locale": "bn" }))).toBe("bn");
    expect(pickLocale(jar({}))).toBe("en");
  });
  it("ignores unknown or tampered values", () => {
    expect(pickLocale(jar({ "schoolos-locale-pref": "fr", "schoolos-locale": "bn" }))).toBe("bn");
    expect(pickLocale(jar({ "schoolos-locale-pref": "__proto__", "schoolos-locale": "toString" }))).toBe("en");
    expect(pickLocale(jar({ "schoolos-locale-pref": "constructor" }))).toBe("en");
  });
  it("the action refuses anything but a supported language before touching cookies", async () => {
    for (const bad of ["fr", "", "__proto__", "constructor", "en ", "<script>"]) expect(await setLocalePrefAction(bad)).toEqual({ ok: false });
  });
  it("the label for the switcher exists in every language", () => {
    for (const l of Object.values(locales) as Array<Record<string, string>>) expect(l.language).toBeTruthy();
  });
});
