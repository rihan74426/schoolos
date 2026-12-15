"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { supportedLocales } from "@schoolos/i18n";
import { LOCALE_PREF_COOKIE } from "@/lib/locale-pick";

/** Remember this browser's language. Needs no sign-in: it holds one of three fixed values and nothing about the person. */
export async function setLocalePrefAction(locale: string): Promise<{ ok: boolean }> {
  if (!(supportedLocales as string[]).includes(locale)) return { ok: false };
  (await cookies()).set(LOCALE_PREF_COOKIE, locale, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
  return { ok: true };
}
