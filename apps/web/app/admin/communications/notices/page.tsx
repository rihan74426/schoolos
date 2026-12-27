import { randomUUID } from "node:crypto";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { can } from "@schoolos/core";
import { connectDb, Institution } from "@schoolos/db";
import { NoticeComposer } from "@/components/admin/notice-composer";
import { PageHeading } from "@/components/admin/page-heading";
import { resolveActiveMembership } from "@/server/auth";
import { listNotices, noticeAudienceOptions } from "@/server/notices";
import { previewNoticeAction, sendNoticeAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { pick } from "@/lib/client-t";

export const dynamic = "force-dynamic";

export default async function NoticesPage() {
  const actor = await resolveActiveMembership();
  const messages = await getMessages();
  const t = makeT(messages);
  await connectDb();
  if (!can(actor.role, "notices:send")) {
    return <><PageHeading title={t("ntcTitle")} description="" /><Card><p className="m-0 text-sm text-fg-muted">{t("ntcNoSend")}</p></Card></>;
  }
  const [options, recent, school] = await Promise.all([
    noticeAudienceOptions(actor),
    listNotices(actor),
    Institution.findOne({ _id: actor.institutionId }).select("name").lean() as unknown as Promise<{ name?: string } | null>,
  ]);
  return (
    <>
      <PageHeading title={t("ntcTitle")} description={t("ntcDesc")} />
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("ntcNew")}</h2>
        <NoticeComposer send={sendNoticeAction} preview={previewNoticeAction} nonce={randomUUID()} grades={options.grades} sections={options.sections} schoolName={school?.name ?? t("feeSchool")} labels={pick(messages, "nc")} />
      </Card>
      <Card>
        <h2 className="m-0 text-base font-semibold">{t("ntcRecent")}</h2>
        {recent.length ? (
          <div className="grid gap-3">
            {recent.map((n) => (
              <div key={n.id}>
                <p className="m-0 font-semibold">{n.title}</p>
                <p className="m-0 text-sm text-fg-muted">{n.audience} · {new Date(n.at).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })}{n.sendSms ? t("ntcSmsQueued", { n: n.smsQueued }) : ""}</p>
                <p className="m-0 mt-1 whitespace-pre-line text-sm">{n.body}</p>
                {n.sendSms ? <Badge>{t("ntcSms")}</Badge> : null}
              </div>
            ))}
          </div>
        ) : <EmptyState title={t("ntcNone")}>{t("ntcNoneBody")}</EmptyState>}
      </Card>
    </>
  );
}
