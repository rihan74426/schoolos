import Link from "next/link";
import { can } from "@schoolos/core";
import { PageHeading } from "@/components/admin/page-heading";
import { SettingsHashRedirect } from "@/components/admin/settings-hash-redirect";
import { Card } from "@/components/ui/card";
import { SETTINGS_CATEGORIES } from "@/lib/settings-areas";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { resolveActiveMembership } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function SettingsHubPage() {
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  if (!can(actor.role, "structure:read")) {
    return (
      <>
        <PageHeading title={t("stInstTitle")} description={t("stViewDesc")} />
        <Card><p className="m-0 text-sm text-fg-muted">{t("stNoView")}</p></Card>
      </>
    );
  }
  const cats = SETTINGS_CATEGORIES.filter((c) => c.slug !== "team" || can(actor.role, "staff:invite") || can(actor.role, "teaching:assign"));
  return (
    <>
      <SettingsHashRedirect />
      <PageHeading title={t("stInstTitle")} description={t("stHubDesc")} />
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
        {cats.map((c) => (
          <li key={c.slug}>
            <Link href={`/admin/settings/${c.slug}`} className="grid min-h-24 content-center gap-1 rounded-card border border-line bg-surface p-4 shadow-card transition duration-200 ease-brand hover:border-brand">
              <strong className="text-base text-fg">{t(`stCat_${c.slug}_title`)}</strong>
              <span className="text-sm text-fg-muted">{t(`stCat_${c.slug}_desc`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
