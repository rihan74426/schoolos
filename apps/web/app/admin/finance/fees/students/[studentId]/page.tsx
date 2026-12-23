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
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function StudentStatementPage(props: { params: Promise<{ studentId: string }> }) {
  const params = await props.params;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  if (!can(actor.role, "fees:read")) return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">Your role cannot view fees.</p></Card>;
  const st = await studentStatement(actor, params.studentId);
  if (!st) return <><PageHeading title="Fee statement" description="" /><Card className="mb-4"><Notice tone="error">Student not found.</Notice></Card></>;
  const money = (n: number) => formatMinor(n, st.currency);
  return (
    <>
      <PageHeading title={`Fee statement: ${st.student.name}`} description={`${st.student.number} · as of ${st.asOf}`} />
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        <Link className="font-semibold text-brand" href="/admin/finance/fees/invoices">← All invoices</Link>
        {can(actor.role, "student:read") ? <Link className="font-semibold text-brand" href={`/admin/students/${params.studentId}`}>{t("linkStudentProfile")}</Link> : null}
      </p>
      <Card className="mb-4 grid gap-4">
        <CardTitle>Summary</CardTitle>
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          {[["Billed", money(st.totals.totalMinor), "text-fg"], ["Paid", money(st.totals.paidMinor), "text-ok"], ["Balance", money(st.totals.balanceMinor), st.totals.balanceMinor ? "text-warn" : "text-fg"], ["Overdue", money(st.totals.overdueMinor), st.totals.overdueMinor ? "text-err" : "text-fg"]].map(([label, value, tone]) => (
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
            <Badge tone={inv.overdue ? "err" : inv.status === "PAID" ? "ok" : "brand"}>{inv.overdue ? "Overdue" : inv.status === "PAID" ? "Paid" : "Open"}</Badge>
          </div>
          <p className="m-0 text-sm text-fg-muted">{inv.period} · due {inv.dueDate} · total {money(inv.totalMinor)} · paid {money(inv.paidMinor)} · balance {money(inv.balanceMinor)}</p>
          {inv.payments.length ? (
            <ul className="m-0 grid list-none gap-1 p-0 text-sm">
              {inv.payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-3 border-t border-line pt-1">
                  <Link className="text-brand" href={`/admin/finance/fees/receipts/${p.id}`}>{p.receiptNumber}</Link>
                  <span>{p.paidOn} · {p.method}</span>
                  <span className={p.kind === "REVERSAL" ? "text-err" : ""}>{money(p.amountMinor)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      )) : <Card><p className="m-0 text-sm text-fg-muted">No invoices for this student yet.</p></Card>}
    </>
  );
}
