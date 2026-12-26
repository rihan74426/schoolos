import { Notice } from "@/components/ui/notice";
import Link from "next/link";
import { can, formatMinor } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { resolveActiveMembership } from "@/server/auth";
import { studentStatement } from "@/server/invoices";
import { invoiceStatusLabel, methodLabel } from "@/lib/fee-text";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function StudentStatementPage(props: { params: Promise<{ studentId: string }> }) {
  const params = await props.params;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  if (!can(actor.role, "fees:read")) return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("feeNoView")}</p></Card>;
  const st = await studentStatement(actor, params.studentId);
  if (!st) return <><PageHeading title={t("linkFeeStatement")} description="" /><Card className="mb-4"><Notice tone="error">{t("feeStudentNotFound")}</Notice></Card></>;
  const money = (n: number) => formatMinor(n, st.currency);
  return (
    <>
      <PageHeading title={t("feeStmtFor", { name: st.student.name })} description={t("feeStmtDesc", { number: st.student.number, date: st.asOf })} />
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        <Link className="font-semibold text-brand" href="/admin/finance/fees/invoices">{t("feeBack")}</Link>
        {can(actor.role, "student:read") ? <Link className="font-semibold text-brand" href={`/admin/students/${params.studentId}`}>{t("linkStudentProfile")}</Link> : null}
      </p>
      <Card className="mb-4 grid gap-4">
        <CardTitle>{t("feeSummary")}</CardTitle>
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          {[[t("feeBilled"), money(st.totals.totalMinor), "text-fg"], [t("feePaid"), money(st.totals.paidMinor), "text-ok"], [t("feeColBalance"), money(st.totals.balanceMinor), st.totals.balanceMinor ? "text-warn" : "text-fg"], [t("feeOverdue"), money(st.totals.overdueMinor), st.totals.overdueMinor ? "text-err" : "text-fg"]].map(([label, value, tone]) => (
            <div key={label} className="rounded-[10px] bg-surface-2 p-2.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{label}</div>
              <div className={cn("text-sm font-bold sm:text-base", tone)}>{value}</div>
            </div>
          ))}
        </div>
      </Card>
      {st.invoices.length ? st.invoices.map((inv) => (
        <Card key={inv.id} className="mb-3 grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link className="font-semibold text-brand" href={`/admin/finance/fees/invoices/${inv.id}`}>{inv.number}</Link>
            <Badge tone={inv.overdue ? "err" : inv.status === "PAID" ? "ok" : "brand"}>{invoiceStatusLabel(t, inv.status, inv.overdue)}</Badge>
          </div>
          <p className="m-0 text-sm text-fg-muted">{t("feeStmtLine", { period: inv.period, due: inv.dueDate, total: money(inv.totalMinor), paid: money(inv.paidMinor), balance: money(inv.balanceMinor) })}</p>
          {inv.payments.length ? (
            <ul className="m-0 grid list-none gap-1 p-0 text-sm">
              {inv.payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-3 border-t border-line pt-1">
                  <Link className="text-brand" href={`/admin/finance/fees/receipts/${p.id}`}>{p.receiptNumber}</Link>
                  <span>{p.paidOn} · {methodLabel(t, p.method)}</span>
                  <span className={p.kind === "REVERSAL" ? "text-err" : ""}>{money(p.amountMinor)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      )) : <Card><p className="m-0 text-sm text-fg-muted">{t("feeNoStmtInv")}</p></Card>}
    </>
  );
}
