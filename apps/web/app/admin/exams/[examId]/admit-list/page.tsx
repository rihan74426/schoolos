import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { resolveActiveMembership } from "@/server/auth";
import { AdmitListForm } from "./admit-list-form";
import { getMessages } from "@/lib/locale";
import { pick } from "@/lib/client-t";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function AdmitListPage(props: { params: Promise<{ examId: string }> }) {
  const { examId } = await props.params;
  const actor = await resolveActiveMembership();
  await connectDb();
  const messages = await getMessages();
  const t = makeT(messages);
  if (!can(actor.role, "exams:any-section")) return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("admNoAccess")}</p></Card>;
  return (
    <>
      <PageHeading title={t("admTitle")} description={t("admSub")} />
      <p><Link href={`/admin/exams/${examId}`}>{t("skBackExam")}</Link></p>
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("admYourList")}</h2>
        <p className="m-0 mb-3 text-xs text-fg-muted">
          {t("admHint")}
        </p>
        <AdmitListForm examId={examId} labels={pick(messages, "adm")} />
      </Card>
    </>
  );
}
