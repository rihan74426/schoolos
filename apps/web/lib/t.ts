import { locales } from "@schoolos/i18n";
import { fill } from "@/lib/tour-text";

export type T = (key: string, values?: Record<string, string | number>) => string;

/** Translator for one language. An unknown key falls back to English, then to the key itself, so a gap never renders blank. */
export function makeT(messages: Record<string, string>): T {
  const en = locales.en as Record<string, string>;
  return (key, values) => {
    const text = messages[key] ?? en[key] ?? key;
    return values ? fill(text, values) : text;
  };
}

export const tEn: T = makeT(locales.en as Record<string, string>);
