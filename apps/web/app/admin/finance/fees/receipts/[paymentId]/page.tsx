import { Notice } from "@/components/ui/notice";
import { Card } from "@/components/ui/card";
import { can, formatMinor } from "@schoolos/core";
import { resolveActiveMembership } from "@/server/auth";
import { getReceipt } from "@/server/invoices";
import { connectDb, Institution } from "@schoolos/db";
import { invoiceStatusLabel, methodLabel } from "@/lib/fee-text";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function ReceiptPage(props: { params: Promise<{ paymentId: string }> }) {
  const params = await props.params;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  if (!can(actor.role, "fees:read")) return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("feeNoView")}</p></Card>;
  const r = await getReceipt(actor, params.paymentId);
  if (!r) return <Card className="mb-4"><Notice tone="error">{t("feeReceiptNotFound")}</Notice></Card>;
  const school = (await Institution.findOne({ _id: actor.institutionId }).select("name").lean()) as { name: string } | null;
  const money = (n: number) => formatMinor(n, r.currency);
  return (
    <section className="mb-4 max-w-xl rounded-xl border border-border bg-surface p-[22px] shadow-card">
      <h1 className="m-0 text-xl font-bold">{school?.name ?? t("feeSchool")}</h1>
      <h2 className="m-0 text-base font-semibold">{r.receipt.kind === "REVERSAL" ? t("feeReversalTitle") : t("feeReceiptTitle")} {r.receipt.receiptNumber}</h2>
      {r.receipt.reversed ? <Notice tone="error"><strong>{t("feeReversedNotice")}</strong></Notice> : null}
      {r.receipt.kind === "REVERSAL" ? <p>{t("feeReasonLine", { reason: r.receipt.reason ?? "" })}</p> : null}
      <p>{t("feeDateLine", { date: r.receipt.paidOn })}</p>
      <p>{t("feeStudentLine", { name: r.student.name, number: r.student.number })}</p>
      <p>{t("feeInvoiceLine", { number: r.invoice.number, period: r.invoice.period })}</p>
      <p><strong>{t("feeAmtLine", { label: r.receipt.kind === "REVERSAL" ? t("feeAmountReturned") : t("feeAmountReceived"), amount: money(Math.abs(r.receipt.amountMinor)), method: methodLabel(t, r.receipt.method) })}</strong>{r.receipt.reference ? ` (${r.receipt.reference})` : ""}</p>
      <p>{t("feeBalanceOn", { amount: money(r.summary.balanceMinor) })}</p>
      <p className="m-0 text-sm text-fg-muted">{t("feeComputerGen")}</p>
    </section>
  );
}
