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

export const dynamic = "force-dynamic";
const ROLE_NAME: Record<string, string> = { ADMIN: "Admins", PRINCIPAL: "Principals", VICE_PRINCIPAL: "Vice principals", ACADEMIC_COORDINATOR: "Coordinators", TEACHER: "Teachers", ACCOUNTS: "Accounts staff" };

export default async function PlanPage(props: { params: Promise<{ planId: string }> }) {
  const { planId } = await props.params;
  const actor = await requirePermission("plans:work");
  await connectDb();
  const d = await getPlanDetail(actor, planId);
  if (!d) return <><PageHeading title="Plan" description="" /><Card className="mb-4"><Notice tone="error">Plan not found, or not on the front board yet.</Notice></Card></>;
  const { plan, progress } = { plan: d.plan, progress: d.plan.progress };
  return (
    <>
      <PageHeading title={plan.title} description={plan.summary || "No summary."} />
      <p><Link href="/admin/plans">← Plans</Link></p>
      <Card className="mb-4">
        <p className="m-0 text-sm"><b>{progress.percent}%</b> done · {progress.done} of {progress.total} goals · {progress.remaining} left</p>
        <div className="mt-2 h-2 w-full overflow-hidden rounded bg-surface-2"><div className="h-2 rounded bg-brand" style={{ width: `${progress.percent}%` }} /></div>
      </Card>
      {d.assignable ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">Hand a goal to your team</h2>
          <ActionForm action={assignPlanGoalAction} submitLabel="Give goal">
            <input type="hidden" name="planId" value={plan.id} />
            <Input name="title" placeholder="Goal for the team" required minLength={3} maxLength={140} />
            <Input name="plannedDay" type="date" aria-label="Planned day (optional)" />
            <select name="target" required defaultValue="">
              <option value="" disabled>Who?</option>
              {d.roles.map((r) => <option key={r} value={`role:${r}`}>Everyone: {ROLE_NAME[r] ?? r}</option>)}
              {d.people.map((m) => <option key={m.id} value={`member:${m.id}`}>{m.name} ({ROLE_NAME[m.role] ?? m.role})</option>)}
            </select>
          </ActionForm>
        </Card>
      ) : <Notice tone="error">{plan.status === "ON_BOARD" ? "Goals can be handed out in the plan's month, or the month before it." : "This plan is not on the front board."}</Notice>}
      <Card className="mb-4">
        <h2 className="m-0 mb-2 text-base font-semibold">Goals under this plan</h2>
        {d.goals.length ? <div className="overflow-x-auto"><table><thead><tr><th>Person</th><th>Goal</th><th>Day</th><th>Status</th></tr></thead><tbody>
          {d.goals.map((g) => <tr key={g.id}><td>{g.person}</td><td>{g.title}</td><td>{g.plannedDay ?? "—"}</td><td>{g.done ? `Done${g.note ? `: ${g.note}` : ""}` : "Open"}</td></tr>)}
        </tbody></table></div> : <p className="m-0 text-sm text-fg-muted">Nobody has been given a goal yet.</p>}
      </Card>
      {plan.status === "ON_BOARD" && ["OWNER", "ADMIN", "PRINCIPAL"].includes(actor.role) ? <ActionForm action={closePlanAction} submitLabel="Close this plan"><input type="hidden" name="planId" value={plan.id} /></ActionForm> : null}
    </>
  );
}
