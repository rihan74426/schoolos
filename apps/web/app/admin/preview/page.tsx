import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { canPreview } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { locales } from "@schoolos/i18n";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { previewModel } from "@/lib/preview";
import { pickLocale } from "@/lib/locale-pick";
import { makeT } from "@/lib/t";
import { requirePermission } from "@/server/auth";
import { logPreview } from "@/server/preview";

export const dynamic = "force-dynamic";

/**
 * Role preview. The real signed-in person stays the actor for every check here; the chosen role only decides what is drawn.
 * The page reads no school records and contains no forms, so it cannot change anything.
 */
export default async function PreviewPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const actor = await requirePermission("roles:preview");
  const { role } = await searchParams;
  if (!role || !canPreview(actor.role, role)) notFound();
  await connectDb();
  const store = await cookies();
  const t = makeT(locales[pickLocale((n) => store.get(n)?.value)] as Record<string, string>);
  await logPreview(actor, role);
  const roleName = t(`role_${role}`);
  const m = previewModel(actor.role, role, t);
  return (
    <>
      <div role="status" className="sticky top-14 z-10 -mx-4 mb-6 flex flex-wrap items-center gap-3 border-b border-warn bg-[color-mix(in_srgb,var(--warn)_16%,var(--surface))] px-4 py-3 sm:mx-0 sm:rounded-card sm:border">
        <strong className="text-sm text-fg">{t("previewBanner", { role: roleName })}</strong>
        <Badge tone="warn">{t("previewSample")}</Badge>
        <Link href="/admin/dashboard" className={buttonVariants({ variant: "secondary", size: "sm", className: "ms-auto" })}>{t("previewExit")}</Link>
      </div>
      <p className="m-0 mb-6 text-sm text-fg-muted">{t("previewNote")}</p>
      <section aria-labelledby="pv-menu" className="mb-6">
        <h2 id="pv-menu" className="m-0 mb-3 text-lg font-semibold text-fg">{t("previewMenu")}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {m.nav.map((g) => (
            <div key={g.id} className="rounded-card border border-line bg-surface p-4 shadow-card">
              <p className="m-0 mb-2 text-xs font-bold text-fg-muted">{g.label}</p>
              <ul className="m-0 grid list-none gap-1 p-0 text-sm text-fg">{g.items.map((i) => <li key={i.href}>{i.label}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>
      <section aria-labelledby="pv-tiles" className="mb-6">
        <h2 id="pv-tiles" className="m-0 mb-3 text-lg font-semibold text-fg">{t("previewTiles")}</h2>
        <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-4">
          {m.tiles.map((x) => (
            <div key={x.label} className="grid min-h-24 content-between gap-1 rounded-card border border-line bg-surface p-4 shadow-card">
              <span className="text-xs font-semibold text-fg-muted">{x.label}</span>
              <span className="text-2xl font-bold text-fg">{x.sample} <Badge tone="muted">{t("previewSample")}</Badge></span>
            </div>
          ))}
        </div>
      </section>
      <section aria-labelledby="pv-actions" className="mb-6">
        <h2 id="pv-actions" className="m-0 mb-3 text-lg font-semibold text-fg">{t("previewActions")}</h2>
        {m.actions.length ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">{m.actions.map((a) => <li key={a.href}><span className="inline-flex min-h-tap items-center rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold text-fg">{a.label}</span></li>)}</ul>
        ) : <p className="m-0 text-sm text-fg-muted">{t("previewNoActions")}</p>}
      </section>
      {m.hidden.length ? (
        <section aria-labelledby="pv-hidden" className="mb-6">
          <h2 id="pv-hidden" className="m-0 mb-3 text-lg font-semibold text-fg">{t("previewHidden")}</h2>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">{m.hidden.map((h) => <li key={h}><Badge tone="muted">{h}</Badge></li>)}</ul>
        </section>
      ) : null}
    </>
  );
}
