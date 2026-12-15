import "server-only";
import { cookies } from "next/headers";
import { locales } from "@schoolos/i18n";
import { pickLocale, type Locale } from "./locale-pick";

export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  return pickLocale((name) => store.get(name)?.value);
}

/** Language strings for this visitor (own choice, else the school default, else English). */
export async function getMessages(): Promise<Record<string, string>> {
  return locales[await getLocale()] as Record<string, string>;
}
