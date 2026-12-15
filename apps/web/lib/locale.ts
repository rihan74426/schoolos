import "server-only";
import { cookies } from "next/headers";
import { locales } from "@schoolos/i18n";

/** Language strings for this visitor. The cookie is set from the school's default language; anything unknown falls back to English. */
export async function getMessages(): Promise<Record<string, string>> {
  const requested = (await cookies()).get("schoolos-locale")?.value;
  const key = requested && Object.prototype.hasOwnProperty.call(locales, requested) ? (requested as keyof typeof locales) : "en";
  return locales[key] as Record<string, string>;
}
