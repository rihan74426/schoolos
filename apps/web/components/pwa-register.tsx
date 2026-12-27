"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Registers the service worker (production only) and offers "Install app" when the browser allows it. */
export function PwaRegister({ label }: { label: string }) {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => null);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallEvent);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!installEvent) return null;
  return (
    <button
      type="button"
      className="inline-flex min-h-9 items-center rounded-[10px] border border-line-strong bg-surface px-3 text-xs font-semibold text-fg hover:bg-surface-2 print:hidden"
      onClick={async () => {
        await installEvent.prompt();
        setInstallEvent(null);
      }}
    >
      {label}
    </button>
  );
}
