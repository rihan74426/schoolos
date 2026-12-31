import { Notice } from "@/components/ui/notice";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import Link from "next/link";
import { can, formatMinor } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { resolveActiveMembership } from "@/server/auth";
import { todayInDhaka } from "@/server/dates";
import { getInvoiceDetail } from "@/server/invoices";
import { applyAdjustmentAction, recordPaymentAction, reversePaymentAction, voidInvoiceAction } from "../../actions";
import { invoiceStatusLabel, methodLabel } from "@/lib/fee-text";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function InvoicePage(props: { params: Promise<{ invoiceId: string }> }) {
  const params = await props.params;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  if (!can(actor.role, "fees:read")) return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("feeNoView")}</p></Card>;
  const d = await getInvoiceDetail(actor, params.invoiceId);
  if (!d) return <><PageHeading title={t("feeInvoicesTitle")} description="" /><Card className="mb-4"><Notice tone="error">{t("feeInvoiceNotFound")}</Notice></Card></>;
  const { invoice: inv, summary: s, currency: c } = d;
  const money = (n: number) => formatMinor(n, c);
  const open = inv.status === "OPEN";
  return (
    <>
      <PageHeading title={t("feeInvoiceTitle", { number: inv.number })} description={t("feeInvoiceDesc", { name: d.student.name, number: d.student.number, period: inv.period, due: inv.dueDate })} />
      {s.effectiveDueDate !== inv.dueDate ? <Notice tone="hint">{t("feeDueMoved", { date: s.effectiveDueDate })}</Notice> : null}
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        <Link className="font-semibold text-brand" href="/admin/finance/fees/invoices">{t("feeBack")}</Link>
        {d.student.id ? <Link className="font-semibold text-brand" href={`/admin/finance/fees/students/${d.student.id}`}>{t("linkFeeStatement")}</Link> : null}
        {d.student.id && can(actor.role, "student:read") ? <Link className="font-semibold text-brand" href={`/admin/students/${d.student.id}`}>{t("linkStudentProfile")}</Link> : null}
      </p>
      <Card className="mb-4 grid gap-4">
        <div className="flex items-center justify-between gap-2">
          <CardTitle>{t("feeSummary")}</CardTitle>
          <Badge tone={inv.status === "VOID" ? "muted" : inv.status === "PAID" ? "ok" : s.overdue ? "err" : "brand"}>{invoiceStatusLabel(t, inv.status, s.overdue)}</Badge>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[[t("feeColTotal"), money(s.totalMinor), "text-fg"], [t("feePaid"), money(inv.paidMinor), "text-ok"], [t("feeColBalance"), money(s.balanceMinor), s.balanceMinor ? "text-warn" : "text-fg"]].map(([label, value, tone]) => (
            <div key={label} className="rounded-[10px] bg-surface-2 p-2.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{label}</div>
              <div className={cn("text-sm font-bold sm:text-base", tone)}>{value}</div>
            </div>
          ))}
        </div>
        {inv.voidReason ? <p className="m-0 text-sm text-fg-muted">{t("feeVoidedReason", { reason: inv.voidReason })}</p> : null}
        <ul className="m-0 grid list-none gap-1 p-0 text-sm">
          {inv.lines.map((l) => <li key={l.title} className="flex justify-between gap-3 border-b border-line py-1.5"><span>{l.title}</span><span>{money(l.amountMinor)}</span></li>)}
          {inv.discountMinor ? <li className="flex justify-between gap-3 py-1.5 text-ok"><span>{t("feeDiscount")}</span><span>−{money(inv.discountMinor)}</span></li> : null}
          <li className="flex justify-between gap-3 py-1.5"><span>{t("feeLateFee")}</span><span>{money(s.lateDueMinor)}</span></li>
        </ul>
        {inv.settledOn ? <p className="m-0 text-xs text-fg-muted">{t("feeSettled", { date: inv.settledOn })}</p> : null}
      </Card>
      {open && can(actor.role, "fees:write") ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("feeRecordPay")}</h2>
          <ActionForm action={recordPaymentAction} submitLabel={t("feeRecordPay")}>
            <input type="hidden" name="invoiceId" value={inv.id} />
            <label>{t("feeAmountTaka")}<Input name="amount" inputMode="decimal" required defaultValue={(s.balanceMinor / 100).toFixed(2)} /></label>
            <label>{t("feeMethod")}<Select name="method"><option value="CASH">{t("feeCash")}</option><option value="BKASH">{t("feeBkash")}</option><option value="NAGAD">{t("feeNagad")}</option><option value="BANK">{t("feeBank")}</option><option value="OTHER">{t("feeOther")}</option></Select></label>
            <label>{t("feeReference")}<Input name="reference" maxLength={60} /></label>
            <label>{t("feeReceivedOn")}<Input name="paidOn" type="date" required defaultValue={todayInDhaka()} max={todayInDhaka()} /></label>
          </ActionForm>
        </Card>
      ) : null}
      {open && can(actor.role, "fees:waive") ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("feeAdjTitle")}</h2>
          <p className="m-0 text-sm text-fg-muted">{t("feeAdjDesc", { pct: d.scholarshipCapPercent })}</p>
          <ActionForm action={applyAdjustmentAction} submitLabel={t("feeApply")}>
            <input type="hidden" name="invoiceId" value={inv.id} />
            <label>{t("feeType")}<Select name="kind"><option value="LATE_FEE_REMIT">{t("feeRemit")}</option><option value="DISCOUNT">{t("feeDiscount")}</option></Select></label>
            <label>{t("feeAmountTaka")}<Input name="amount" inputMode="decimal" required /></label>
            <label>{t("feeReason")}<Textarea name="reason" rows={2} required minLength={10} maxLength={300} /></label>
          </ActionForm>
        </Card>
      ) : null}
      {open && inv.paidMinor === 0 && can(actor.role, "fees:reverse") ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("feeVoidTitle")}</h2>
          <p className="m-0 text-sm text-fg-muted">{t("feeVoidDesc")}</p>
          <ActionForm action={voidInvoiceAction} submitLabel={t("feeVoidTitle")} confirm={t("confirmVoidInvoice")}>
            <input type="hidden" name="invoiceId" value={inv.id} />
            <label>{t("feeReason")}<Textarea name="reason" rows={2} required minLength={10} maxLength={300} /></label>
          </ActionForm>
        </Card>
      ) : null}
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("feePayments")}</h2>
        {d.payments.length ? <ul className="m-0 list-disc ps-[18px] text-[13px]">{d.payments.map((p) => (
          <li key={p.id}>
            <Link href={`/admin/finance/fees/receipts/${p.id}`}>{p.receiptNumber}</Link> · {p.kind === "REVERSAL" ? t("feeReversalLine", { amount: money(-p.amountMinor), reason: p.reason ?? "" }) : money(p.amountMinor)} · {methodLabel(t, p.method)} · {p.paidOn}{p.reference ? ` · ${p.reference}` : ""}{p.reversed ? ` · ${t("feeReversedTag")}` : ""}
            {p.kind === "PAYMENT" && !p.reversed && inv.status !== "VOID" && can(actor.role, "fees:reverse") ? (
              <ActionForm action={reversePaymentAction} submitLabel={t("feeReversePay")} confirm={t("confirmReversePayment")}>
                <input type="hidden" name="paymentId" value={p.id} />
                <label>{t("feeReason")}<Textarea name="reason" rows={2} required minLength={10} maxLength={300} /></label>
              </ActionForm>
            ) : null}
          </li>
        ))}</ul> : <p className="m-0 text-sm text-fg-muted">{t("feeNoPayments")}</p>}
        {inv.adjustments.length ? <><h3 className="m-0 text-sm font-semibold">{t("feeAdjustments")}</h3><ul className="m-0 list-disc ps-[18px] text-[13px]">{inv.adjustments.map((a, i) => <li key={i}>{t(a.kind === "DISCOUNT" ? "feeAdjDiscountLine" : "feeAdjRemitLine", { amount: money(a.amountMinor), reason: a.reason })}</li>)}</ul></> : null}
      </Card>
    </>
  );
}
