import { locales } from "@schoolos/i18n";

export type Locale = keyof typeof locales;
export const LOCALE_COOKIE = "schoolos-locale"; // the school's default, set when a school is chosen or joined
export const LOCALE_PREF_COOKIE = "schoolos-locale-pref"; // the person's own choice on this browser; wins over the school default

const known = (v: string | undefined): v is Locale => !!v && Object.prototype.hasOwnProperty.call(locales, v);

/** The person's choice first, then the school default, then English. Unknown values (a tampered cookie) are ignored. */
export function pickLocale(get: (name: string) => string | undefined): Locale {
  const pref = get(LOCALE_PREF_COOKIE);
  if (known(pref)) return pref;
  const school = get(LOCALE_COOKIE);
  return known(school) ? school : "en";
}
