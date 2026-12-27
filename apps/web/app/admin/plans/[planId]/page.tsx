import Link from "next/link";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { requirePermission } from "@/server/auth";
import { getPlanDetail } from "@/server/plans";
import { assignPlanGoalAction, closePlanAction } from "../actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function PlanPage(props: { params: Promise<{ planId: string }> }) {
  const { planId } = await props.params;
  const t = makeT(await getMessages());
  const roleName = (r: string) => t(`role_${r}`);
  const actor = await requirePermission("plans:work");
  await connectDb();
  const d = await getPlanDetail(actor, planId);
  if (!d) return <><PageHeading title={t("pdTitle")} description="" /><Card className="mb-4"><Notice tone="error">{t("pdNotFound")}</Notice></Card></>;
  const { plan, progress } = { plan: d.plan, progress: d.plan.progress };
  return (
    <>
      <PageHeading title={plan.title} description={plan.summary || t("pdNoSummary")} />
      <p><Link href="/admin/plans">{t("pdBack")}</Link></p>
      <Card className="mb-4">
        <p className="m-0 text-sm">{t("pdProgress", { percent: progress.percent, done: progress.done, total: progress.total, remaining: progress.remaining })}</p>
        <div className="mt-2 h-2 w-full overflow-hidden rounded bg-surface-2"><div className="h-2 rounded bg-brand" style={{ width: `${progress.percent}%` }} /></div>
      </Card>
      {d.assignable ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">{t("pdHand")}</h2>
          <ActionForm action={assignPlanGoalAction} submitLabel={t("pdGive")}>
            <input type="hidden" name="planId" value={plan.id} />
            <Input name="title" placeholder={t("pdPhGoal")} required minLength={3} maxLength={140} />
            <Input name="plannedDay" type="date" aria-label={t("glPlannedDay")} />
            <select name="target" required defaultValue="">
              <option value="" disabled>{t("pdWho")}</option>
              {d.roles.map((r) => <option key={r} value={`role:${r}`}>{t("glEveryone", { role: roleName(r) })}</option>)}
              {d.people.map((m) => <option key={m.id} value={`member:${m.id}`}>{m.name} ({roleName(m.role)})</option>)}
            </select>
          </ActionForm>
        </Card>
      ) : <Notice tone="error">{plan.status === "ON_BOARD" ? t("pdWindow") : t("pdNotOnBoard")}</Notice>}
      <Card className="mb-4">
        <h2 className="m-0 mb-2 text-base font-semibold">{t("pdGoalsUnder")}</h2>
        {d.goals.length ? <div className="overflow-x-auto"><table><thead><tr><th>{t("pdPerson")}</th><th>{t("pdGoal")}</th><th>{t("pdDay")}</th><th>{t("pdStatus")}</th></tr></thead><tbody>
          {d.goals.map((g) => <tr key={g.id}><td>{g.person}</td><td>{g.title}</td><td>{g.plannedDay ?? "—"}</td><td>{g.done ? (g.note ? t("pdDoneNote", { note: g.note }) : t("pdDone")) : t("pdOpen")}</td></tr>)}
        </tbody></table></div> : <p className="m-0 text-sm text-fg-muted">{t("pdNobody")}</p>}
      </Card>
      {plan.status === "ON_BOARD" && ["OWNER", "ADMIN", "PRINCIPAL"].includes(actor.role) ? <ActionForm action={closePlanAction} submitLabel={t("pdClose")}><input type="hidden" name="planId" value={plan.id} /></ActionForm> : null}
    </>
  );
}
