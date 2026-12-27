import { Card } from "@/components/ui/card";
import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ImportClient } from "@/components/admin/import-client";
import { PageHeading } from "@/components/admin/page-heading";
import { resolveActiveMembership } from "@/server/auth";
import { listCurrentSections } from "@/server/students";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { pick } from "@/lib/client-t";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const actor = await resolveActiveMembership();
  const messages = await getMessages();
  const t = makeT(messages);
  if (!can(actor.role, "student:write")) {
    return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("imNoAccess")}</p></Card>;
  }
  await connectDb();
  const sections = await listCurrentSections(actor);
  return (
    <>
      <PageHeading title={t("imTitle")} description={t("imDesc")} />
      <Card className="mb-4">
        <p className="m-0 text-xs text-fg-muted">
          {t("imColumns")}{" "}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download route handler */}
          <a className="text-sm font-semibold text-brand" href="/admin/students/import/template">{t("imTemplate")}</a> · <Link className="text-sm font-semibold text-brand" href="/admin/students">{t("imBack")}</Link>
        </p>
        <ImportClient sections={sections} labels={pick(messages, "im")} />
      </Card>
    </>
  );
}
