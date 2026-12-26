import { UncertainButtons } from "@/components/admin/uncertain-buttons";
import { Pager } from "@/components/admin/pager";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { resolveActiveMembership } from "@/server/auth";
import { listNotifications } from "@/server/notifications";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function DeliveryLogPage(props: { searchParams: Promise<{ page?: string }> }) {
  const searchParams = await props.searchParams;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  if (!can(actor.role, "notices:send")) {
    return <><PageHeading title={t("cmLog")} description={t("cmLogDesc")} /><Card><p className="m-0 text-sm text-fg-muted">{t("cmLogNoView")}</p></Card></>;
  }
  const page = Math.max(1, Number(searchParams.page) || 1);
  const log = await listNotifications(actor, page);
  const pages = Math.max(1, Math.ceil(log.total / log.pageSize));
  return (
    <>
      <PageHeading title={t("cmLog")} description={t("cmLogLong")} />
      <Card>
        {log.rows.length ? (
          <div className="overflow-x-auto"><table className="table-cards">
            <thead><tr><th>{t("cmColTime")}</th><th>{t("cmColStudent")}</th><th>{t("cmColTo")}</th><th>{t("cmColStatus")}</th><th>{t("cmColTries")}</th><th>{t("cmColNote")}</th></tr></thead>
            <tbody>{log.rows.map((r) => (
              <tr key={r.id}>
                <td data-label={t("cmColTime")}>{new Date(r.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })}</td>
                <td data-label={t("cmColStudent")}>{r.student}</td><td data-label={t("cmColTo")}>{r.to}</td>
                <td data-label={t("cmColStatus")}><Badge tone={r.status === "FAILED" ? "err" : r.status === "UNCERTAIN" ? "warn" : r.status === "DELIVERED" || r.status === "SENT" ? "ok" : "brand"}>{t(`cmSt_${r.status}`)}</Badge></td><td data-label={t("cmColTries")}>{r.attempts}</td><td data-label={t("cmColNote")}>{r.error || "—"}{r.status === "UNCERTAIN" ? <UncertainButtons id={r.id} labels={{ again: t("cmSendAgain"), dismiss: t("cmDoNotSend"), confirm: t("cmConfirmAgain"), failed: t("cmCouldNotUpdate") }} /> : null}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState title={t("cmNoMessages")}>{t("cmNoMessagesBody")}</EmptyState>}
        <Pager page={page} pages={pages} href={(n) => `?page=${n}`} />
      </Card>
    </>
  );
}
