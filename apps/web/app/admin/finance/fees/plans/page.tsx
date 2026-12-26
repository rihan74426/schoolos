import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { can, formatMinor } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { resolveActiveMembership } from "@/server/auth";
import { listFeePlans } from "@/server/invoices";
import { createFeePlanAction, generateInvoicesAction } from "../actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function PlansPage() {
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  const heading = <PageHeading title={t("feeLinkPlans")} description={t("feePlansDesc")} />;
  if (!can(actor.role, "fees:read")) return <>{heading}<Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("feeNoView")}</p></Card></>;
  const { plans, years, levels } = await listFeePlans(actor);
  const canPlan = can(actor.role, "fees:configure");
  const canBill = can(actor.role, "fees:write");
  return (
    <>
      {heading}
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("feePlansH")}</h2>
        {plans.length ? plans.map((p) => (
          <div key={p.id} className="grid gap-2 border-b border-border py-3.5 last:border-b-0">
            <strong>{p.name}</strong> <span className="m-0 text-sm text-fg-muted">{p.year} · {p.level} · {formatMinor(p.totalMinor)}</span>
            <ul className="m-0 list-disc ps-[18px] text-[13px]">{p.lines.map((l) => <li key={l.title}>{l.title}: {formatMinor(l.amountMinor)}</li>)}</ul>
          </div>
        )) : <EmptyState title={t("feeNoPlans")} />}
      </Card>
      {canPlan ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("feeNewPlan")}</h2>
          <ActionForm action={createFeePlanAction} submitLabel={t("feeCreatePlan")}>
            <label>{t("feeName")}<Input name="name" required maxLength={60} placeholder={t("feePlanNamePh")} /></label>
            <label>{t("feeYear")}<Select name="academicYearId" required>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</Select></label>
            <label>{t("feeClass")}<Select name="gradeLevelId"><option value="">{t("feeAllClasses")}</option>{levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></label>
            <label>{t("feeLines")}<Textarea name="lines" rows={4} required placeholder={t("feeLinesPh")} /></label>
          </ActionForm>
        </Card>
      ) : null}
      {canBill && plans.length ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("feeGenTitle")}</h2>
          <p className="m-0 text-sm text-fg-muted">{t("feeGenDesc")}</p>
          <ActionForm action={generateInvoicesAction} submitLabel={t("feeGenerate")}>
            <label>{t("feePlan")}<Select name="planId" required>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></label>
            <label>{t("feeMonth")}<Input name="period" type="month" required /></label>
            <label>{t("feeDueDate")}<Input name="dueDate" type="date" required /></label>
          </ActionForm>
        </Card>
      ) : null}
    </>
  );
}
