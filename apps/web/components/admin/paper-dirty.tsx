"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { ActionForm } from "@/components/admin/action-form";
import { Select } from "@/components/ui/select";
import { makeClientT, type ClientT, type Labels } from "@/lib/client-t";
import { cn } from "@/lib/utils";

type Ctx = { dirty: boolean; setDirty: (v: boolean) => void; t: ClientT };
const fallback: Ctx = { dirty: false, setDirty: () => {}, t: makeClientT({}) };
const PaperDirtyContext = createContext<Ctx>(fallback);

/** Shares "the editor has unsaved changes" with the buttons that act on the saved version (preview, review, copy). */
export function PaperDirtyProvider({ labels, children }: { labels: Labels; children?: ReactNode }) {
  const [dirty, setDirty] = useState(false);
  const t = useMemo(() => makeClientT(labels), [labels]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const value = useMemo(() => ({ dirty, setDirty, t }), [dirty, t]);
  return <PaperDirtyContext.Provider value={value}>{children}</PaperDirtyContext.Provider>;
}

export const usePaperDirty = () => useContext(PaperDirtyContext);

export function DirtyStatus({ className }: { className?: string }) {
  const { dirty, t } = usePaperDirty();
  return (
    <p role="status" aria-live="polite" className={cn("m-0 rounded-[10px] px-3 py-2 text-sm", dirty ? "bg-[color-mix(in_srgb,var(--err)_12%,transparent)] font-semibold text-err" : "text-fg-muted", className)}>
      {dirty ? t("pwUnsaved") : t("pwSaved")}
    </p>
  );
}

/** An action form that stays disabled while there are unsaved edits, because it works on the saved version. */
export function GuardedActionForm(props: ComponentProps<typeof ActionForm>) {
  const { dirty, t } = usePaperDirty();
  return <ActionForm {...props} disabled={dirty} hint={dirty ? t("pwSaveFirst") : undefined} />;
}

/** PDF preview or download: also needs the saved version. */
export function PaperPreviewForm({ action, approved }: { action: string; approved: boolean }) {
  const { dirty, t } = usePaperDirty();
  return (
    <form method="get" action={action} className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm font-medium">{t("pvLogo")}
        <Select name="logo" defaultValue=""><option value="">{t("pvLogoDefault")}</option><option value="top">{t("pvLogoTop")}</option><option value="watermark">{t("pvLogoWatermark")}</option><option value="both">{t("pvLogoBoth")}</option><option value="none">{t("pvLogoNone")}</option></Select>
      </label>
      {approved ? null : <input type="hidden" name="draft" value="1" />}
      <button type="submit" disabled={dirty} title={dirty ? t("pwSaveFirst") : undefined} className="min-h-11 text-sm font-semibold text-brand disabled:opacity-50">{approved ? t("pvDownload") : t("pvPreview")}</button>
    </form>
  );
}
