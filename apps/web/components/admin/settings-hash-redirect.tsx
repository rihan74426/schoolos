"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { settingsLinkFor } from "@/lib/settings-areas";

/** Sends an old /admin/settings#section link (a hash never reaches the server) to the page that now holds that section. */
export function SettingsHashRedirect() {
  const router = useRouter();
  useEffect(() => {
    const to = settingsLinkFor(window.location.hash);
    if (to) router.replace(to);
  }, [router]);
  return null;
}
