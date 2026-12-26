import { Pager } from "@/components/admin/pager";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import Link from "next/link";
import { can, formatMinor } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { resolveActiveMembership } from "@/server/auth";
import { listInvoices } from "@/server/invoices";
import { invoiceStatusLabel, methodLabel } from "@/lib/fee-text";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function InvoicesPage(props: { searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  const searchParams = await props.searchParams;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  const heading = <PageHeading title={t("feeInvoicesTitle")} description={t("feeInvoicesDesc")} />;
  if (!can(actor.role, "fees:read")) return <>{heading}<Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("feeNoView")}</p></Card></>;
  const page = Math.max(1, Number(searchParams.page) || 1);
  const status = ["OPEN", "PAID", "OVERDUE"].includes(searchParams.status ?? "") ? searchParams.status : "";
  const list = await listInvoices(actor, { status, q: searchParams.q, page });
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const qs = (p: number) => `?${new URLSearchParams({ ...(status ? { status } : {}), ...(searchParams.q ? { q: searchParams.q } : {}), page: String(p) })}`;
  return (
    <>
      {heading}
      <Card className="mb-4">
        <form method="get" className="grid gap-3 md:grid-cols-[1fr_200px_auto] md:items-end">
          <label className="grid gap-1 text-sm font-medium text-fg">{t("feeSearchStudent")}<Input name="q" defaultValue={searchParams.q ?? ""} placeholder={t("feeNameOrNumber")} /></label>
          <label className="grid gap-1 text-sm font-medium text-fg">{t("feeStatus")}<Select name="status" defaultValue={status}><option value="">{t("feeAll")}</option><option value="OPEN">{t("feeOpen")}</option><option value="OVERDUE">{t("feeOverdue")}</option><option value="PAID">{t("feePaid")}</option></Select></label>
          <Button type="submit">{t("feeFilter")}</Button>
        </form>
      </Card>
      <Card>
        {list.rows.length ? (
          <div className="overflow-x-auto"><table className="table-cards">
            <thead><tr><th>{t("feeColInvoice")}</th><th>{t("feeColStudent")}</th><th>{t("feeColPeriod")}</th><th>{t("feeColDue")}</th><th>{t("feeColTotal")}</th><th>{t("feeColBalance")}</th><th>{t("feeStatus")}</th></tr></thead>
            <tbody>{list.rows.map((r) => (
              <tr key={r.id}>
                <td data-label={t("feeColInvoice")}><Link className="font-semibold text-brand" href={`/admin/finance/fees/invoices/${r.id}`}>{r.number}</Link></td>
                <td data-label={t("feeColStudent")}><Link className="text-brand" href={`/admin/finance/fees/students/${r.studentId}`}>{r.student.name}</Link> <small className="text-fg-muted">{r.student.number}</small></td>
                <td data-label={t("feeColPeriod")}>{r.period}</td><td data-label={t("feeColDue")}>{r.dueDate}</td>
                <td data-label={t("feeColTotal")}>{formatMinor(r.totalMinor, list.currency)}</td><td data-label={t("feeColBalance")}>{formatMinor(r.balanceMinor, list.currency)}</td>
                <td data-label={t("feeStatus")}><Badge tone={r.overdue ? "err" : r.status === "PAID" ? "ok" : "brand"}>{invoiceStatusLabel(t, r.status, r.overdue)}</Badge></td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState title={t("feeNoInvoices")}>{t("feeNoInvoicesBody")}</EmptyState>}
        <Pager page={page} pages={pages} href={qs} />
      </Card>
    </>
  );
}
