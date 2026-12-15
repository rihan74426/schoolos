"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setLocalePrefAction } from "@/app/locale-actions";

const OPTIONS = [
  { code: "en", label: "English", short: "EN" },
  { code: "bn", label: "বাংলা", short: "বাং" },
  { code: "ar", label: "العربية", short: "عر" },
] as const;

/** Three buttons in each language's own name, so a reader can find theirs without reading the current language. */
export function LanguageSwitch({ current, label }: { current: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1">
      {OPTIONS.map((o) => (
        <button
          key={o.code}
          type="button"
          lang={o.code}
          title={o.label}
          aria-label={o.label}
          aria-current={o.code === current ? "true" : undefined}
          disabled={pending}
          onClick={() => start(async () => { if (o.code !== current) { await setLocalePrefAction(o.code); router.refresh(); } })}
          className={`min-h-9 min-w-9 rounded-[10px] px-2 text-xs font-semibold ${o.code === current ? "bg-brand-soft text-brand" : "text-fg-muted hover:bg-surface-2"}`}
        >
          {o.short}
        </button>
      ))}
    </div>
  );
}
