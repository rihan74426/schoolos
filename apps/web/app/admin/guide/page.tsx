import Link from "next/link";
import { can } from "@schoolos/core";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { getMessages } from "@/lib/locale";
import { guidesFor } from "@/lib/guide";
import { makeT } from "@/lib/t";
import { resolveActiveMembership } from "@/server/auth";

export const dynamic = "force-dynamic";

/** How-to guides for the jobs this person's role can do. Read only; every link opens the real screen. */
export default async function GuidePage() {
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  const guides = guidesFor((p) => can(actor.role, p));
  return (
    <>
      <PageHeading title={t("guideTitle")} description={t("guideSub")} />
      {guides.length ? guides.map((g) => (
        <Card key={g.id} className="mb-3">
          <details>
            <summary className="min-h-11 cursor-pointer text-base font-semibold">{t(`guide_${g.id}_title`)}</summary>
            <ol className="mb-3 mt-2 grid gap-2 ps-5 text-sm">
              {Array.from({ length: g.steps }, (_, i) => <li key={i}>{t(`guide_${g.id}_s${i + 1}`)}</li>)}
            </ol>
            <Link href={g.href} className="inline-flex min-h-11 items-center font-semibold text-brand">{t("guideOpen")}</Link>
          </details>
        </Card>
      )) : <EmptyState title={t("guideNone")} />}
    </>
  );
}
