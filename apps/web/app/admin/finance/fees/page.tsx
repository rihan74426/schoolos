import { Notice } from "@/components/ui/notice";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import Link from "next/link";
import { can, formatMinor } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { resolveActiveMembership } from "@/server/auth";
import { collectionSummary } from "@/server/invoices";
import { todayInDhaka } from "@/server/dates";
import { getInstitutionPolicy } from "@/server/policy";
import { updateFeeRulesAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT, type T } from "@/lib/t";

export const dynamic = "force-dynamic";

type LateFee =
  | { mode: "NONE" }
  | { mode: "FLAT"; flatMinor: number; graceDays: number }
  | { mode: "PERCENT_PER_DAY"; percent: number; graceDays: number; capPercent: number };

function describe(t: T, lateFee: LateFee, currency: string) {
  if (lateFee.mode === "NONE") return t("feeLateNone");
  const n = lateFee.graceDays;
  if (lateFee.mode === "FLAT") return t(n ? "feeLateFlatGrace" : "feeLateFlat", { amount: formatMinor(lateFee.flatMinor, currency), n });
  return t(n ? "feeLatePctGrace" : "feeLatePct", { percent: lateFee.percent, cap: lateFee.capPercent, n });
}

export default async function FeesPage() {
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  const heading = <PageHeading title={t("fees")} description={t("feeDesc")} />;
  if (!can(actor.role, "fees:read")) {
    return <>{heading}<Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("feeNoView")}</p></Card></>;
  }
  const doc = await getInstitutionPolicy(actor.institutionId);
  const fees = (doc?.policy as { fees: { currency: string; lateFee: LateFee; scholarshipCapPercent: number } } | undefined)?.fees;
  if (!doc || !fees) return <>{heading}<Card className="mb-4"><Notice tone="error">{t("feePolicyMissing")}</Notice></Card></>;
  const late = fees.lateFee;
  const canConfigure = can(actor.role, "fees:configure");
  const sum = await collectionSummary(actor);

  return (
    <>
      {heading}
      <section aria-label={t("feeSumAria")} className="mb-4 grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-4">
        {[
          [t("feeBilled"), formatMinor(sum.billedMinor, sum.currency), t("feeInvoiceCount", { n: sum.invoices }), "text-fg"],
          [t("feeCollected"), formatMinor(sum.collectedMinor, sum.currency), t("feePaymentsReceived"), "text-ok"],
          [t("feeOutstanding"), formatMinor(sum.outstandingMinor, sum.currency), t("feeStillToCollect"), "text-warn"],
          [t("feeOverdue"), formatMinor(sum.overdueMinor, sum.currency), t("feeInvoiceCount", { n: sum.overdueCount }), sum.overdueCount ? "text-err" : "text-fg"],
        ].map(([label, value, hint, tone]) => (
          <div key={label} className="grid gap-1 rounded-card border border-line bg-surface p-4 shadow-card">
            <span className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{label}</span>
            <span className={cn("text-xl font-bold tracking-tight", tone)}>{value}</span>
            <span className="text-xs text-fg-muted">{hint}</span>
          </div>
        ))}
      </section>
      <div className="mb-4 flex flex-wrap gap-2">
        <Link className={buttonVariants()} href="/admin/finance/fees/invoices">{t("feeLinkInvoices")}</Link>
        <Link className={buttonVariants({ variant: "secondary" })} href="/admin/finance/fees/plans">{t("feeLinkPlans")}</Link>
        <Link className={buttonVariants({ variant: "secondary" })} href="/admin/finance/fees/cash-book">{t("cbLink")}</Link>
        <a className={buttonVariants({ variant: "secondary" })} href="/admin/finance/fees/arrears" download>{t("feeArrearsCsv")}</a>
      </div>
      <Card className="mb-4">
        <CardTitle>{t("feeColReport")}</CardTitle>
        <form method="get" action="/admin/finance/fees/collection" className="grid gap-3 md:grid-cols-4 md:items-end">
          <label className="grid gap-1 text-sm font-medium">{t("feeFrom")}<Input type="date" name="from" defaultValue={`${todayInDhaka().slice(0, 8)}01`} required /></label>
          <label className="grid gap-1 text-sm font-medium">{t("feeTo")}<Input type="date" name="to" defaultValue={todayInDhaka()} required /></label>
          <label className="grid gap-1 text-sm font-medium">{t("feeMethod")}<Select name="method" defaultValue=""><option value="">{t("feeAll")}</option><option value="CASH">{t("feeCash")}</option><option value="BANK">{t("feeBank")}</option><option value="BKASH">{t("feeBkash")}</option><option value="NAGAD">{t("feeNagad")}</option><option value="OTHER">{t("feeOther")}</option></Select></label>
          <Button type="submit">{t("feeDownload")}</Button>
        </form>
        <p className="mb-0 mt-2 text-xs text-fg-muted">{t("feeColNote")}</p>
      </Card>
      <Card id="rules" className="grid gap-3">
        <CardTitle>{t("feeRulesTitle")}</CardTitle>
        <p className="m-0 text-sm text-fg-muted">{t("feeRulesSummary", { late: describe(t, late, fees.currency), pct: fees.scholarshipCapPercent })}</p>
        {canConfigure ? (
          <ActionForm action={updateFeeRulesAction} submitLabel={t("feeSaveRules")}>
            <input type="hidden" name="version" value={doc.version} />
            <label>{t("feeLateFee")}
              <Select name="lateMode" defaultValue={late.mode}>
                <option value="NONE">{t("feeModeNone")}</option>
                <option value="FLAT">{t("feeModeFlat")}</option>
                <option value="PERCENT_PER_DAY">{t("feeModePct")}</option>
              </Select>
            </label>
            <label>{t("feeAmountLabel")}
              <Input name="lateAmount" inputMode="decimal" defaultValue={late.mode === "FLAT" ? (late.flatMinor / 100).toFixed(2) : late.mode === "PERCENT_PER_DAY" ? String(late.percent) : ""} />
            </label>
            <label>{t("feeGraceDays")}<Input name="graceDays" inputMode="numeric" defaultValue={late.mode === "NONE" ? 0 : late.graceDays} /></label>
            <label>{t("feeCapPct")}<Input name="capPercent" inputMode="numeric" defaultValue={late.mode === "PERCENT_PER_DAY" ? late.capPercent : 100} /></label>
            <label>{t("feeScholarCap")}<Input name="scholarshipCapPercent" inputMode="numeric" defaultValue={fees.scholarshipCapPercent} /></label>
            <Notice tone="hint">{t("feeRulesHint")}</Notice>
          </ActionForm>
        ) : <Notice tone="hint">{t("feeRulesOwnerOnly")}</Notice>}
      </Card>
    </>
  );
}
