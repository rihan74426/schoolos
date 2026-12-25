"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { locales } from "@schoolos/i18n";

const noSubscribe = () => () => {};

/** The error boundary has no server parent, so it reads the language the layout put on <html lang>. */
export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const lang = useSyncExternalStore(noSubscribe, () => document.documentElement.lang || "en", () => "en");
  const m = (Object.prototype.hasOwnProperty.call(locales, lang) ? locales[lang as keyof typeof locales] : locales.en) as Record<string, string>;
  return (
    <section className="mx-auto grid max-w-md gap-3 rounded-card border border-line bg-surface p-6 text-center shadow-card" role="alert">
      <h1 className="m-0 text-lg font-semibold">{m.errTitle}</h1>
      <p className="m-0 text-sm text-fg-muted">{m.errBody}</p>
      <div><Button onClick={reset}>{m.cmnTryAgain}</Button></div>
    </section>
  );
}
