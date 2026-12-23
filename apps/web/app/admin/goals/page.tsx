import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { requirePermission } from "@/server/auth";
import { getGoalsPage, type GoalView } from "@/server/goals";
import { addGoalAction, removeGoalAction, toggleGoalAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";
const ROLE_NAME: Record<string, string> = { ADMIN: "Admins", PRINCIPAL: "Principals", VICE_PRINCIPAL: "Vice principals", ACADEMIC_COORDINATOR: "Coordinators", TEACHER: "Teachers", ACCOUNTS: "Accounts staff" };

function GoalList({ goals, empty, confirmRemove }: { goals: GoalView[]; empty: string; confirmRemove: string }) {
  if (!goals.length) return <p className="m-0 text-sm text-fg-muted">{empty}</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {goals.map((g) => (
        <li key={g.id} className="flex flex-wrap items-center gap-2 text-sm">
          <ActionForm action={toggleGoalAction} submitLabel={g.done ? "Reopen" : "Done"} className="inline">
            <input type="hidden" name="goalId" value={g.id} /><input type="hidden" name="done" value={g.done ? "0" : "1"} />
          </ActionForm>
          <span className={g.done ? "line-through opacity-60" : ""}>{g.title}</span>
          {g.plannedDay ? <span className="text-xs text-fg-muted">on {g.plannedDay}</span> : null}
          {g.assigned ? <span className="rounded border px-1.5 text-xs">Set for you</span> : null}
          {!g.done ? <ActionForm action={removeGoalAction} submitLabel="Remove" confirm={confirmRemove} className="inline"><input type="hidden" name="goalId" value={g.id} /></ActionForm> : null}
        </li>
      ))}
    </ul>
  );
}

export default async function GoalsPage() {
  const actor = await requirePermission("goals:own");
  const t = makeT(await getMessages());
  await connectDb();
  const p = await getGoalsPage(actor);
  if (!p) return null;
  const roles = [...new Set(p.team.map((t) => t.role))];
  const form = (period: "WEEK" | "MONTH") => (
    <ActionForm action={addGoalAction} submitLabel="Add goal">
      <input type="hidden" name="period" value={period} />
      <Input name="title" placeholder={period === "WEEK" ? "A goal for this week" : "A task for this month"} required minLength={3} maxLength={140} />
      <select name="periodKey" defaultValue="">
        <option value="">{period === "WEEK" ? "This week" : "This month"}</option>
        <option value={period === "WEEK" ? p.nextWeekKey : p.nextMonthKey}>{period === "WEEK" ? "Next week" : "Next month"}</option>
      </select>
      <Input name="plannedDay" type="date" min={p.today} aria-label="Planned day (optional)" />
      {p.canAssign ? (
        <select name="target" defaultValue="me" aria-label="For">
          <option value="me">For me</option>
          {roles.map((r) => <option key={r} value={`role:${r}`}>Everyone: {ROLE_NAME[r] ?? r}</option>)}
          {p.team.map((t) => <option key={t.membershipId} value={`member:${t.membershipId}`}>{t.name} ({ROLE_NAME[t.role] ?? t.role})</option>)}
        </select>
      ) : null}
    </ActionForm>
  );
  return (
    <>
      <PageHeading title="Goals" description="Your plan for the week (Saturday to Friday) and the month." />
      {p.prompt === "ASK" ? <Notice tone="error">It is Saturday, a new week. Set your goals for this week below.</Notice> : null}
      {p.prompt === "REMIND" ? <Notice tone="error">You have not set goals for this week yet.</Notice> : null}
      {p.dueToday.length ? <Card className="mb-4"><h2 className="m-0 mb-2 text-base font-semibold">Planned for today</h2><GoalList confirmRemove={t("confirmRemoveGoal")} goals={p.dueToday} empty="" /></Card> : null}
      <Card className="mb-4">
        <h2 className="m-0 mb-2 text-base font-semibold">This week (Saturday {p.weekKey} to Friday)</h2>
        <GoalList confirmRemove={t("confirmRemoveGoal")} goals={p.week} empty="No goals yet for this week." />
        {p.nextWeek.length ? <><h3 className="mb-1 mt-3 text-sm font-semibold">Next week</h3><GoalList confirmRemove={t("confirmRemoveGoal")} goals={p.nextWeek} empty="" /></> : null}
        <div className="mt-3">{form("WEEK")}</div>
      </Card>
      <Card className="mb-4">
        <h2 className="m-0 mb-2 text-base font-semibold">This month ({p.monthKey})</h2>
        <GoalList confirmRemove={t("confirmRemoveGoal")} goals={p.month} empty="No tasks yet for this month." />
        {p.nextMonth.length ? <><h3 className="mb-1 mt-3 text-sm font-semibold">Next month</h3><GoalList confirmRemove={t("confirmRemoveGoal")} goals={p.nextMonth} empty="" /></> : null}
        <div className="mt-3">{form("MONTH")}</div>
      </Card>
      {p.lastYear.done.length ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">What you finished in this week last year ({p.lastYear.weekKey})</h2>
          <ul className="m-0 pl-5 text-sm">{p.lastYear.done.map((g) => <li key={g.id}>{g.title}{g.note ? <span className="text-fg-muted"> — {g.note}</span> : null}</li>)}</ul>
        </Card>
      ) : null}
      {p.canAssign ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">Your team</h2>
          <p className="m-0 mb-2 text-xs text-fg-muted">Use the “For” list above to set a goal for everyone of a role, or one person at a time. Done goals are the person&apos;s own tick.</p>
          {p.team.length ? <div className="overflow-x-auto"><table><thead><tr><th>Person</th><th>Role</th><th>This week</th><th>This month</th></tr></thead><tbody>
            {p.team.map((t) => <tr key={t.membershipId}><td>{t.name}</td><td>{ROLE_NAME[t.role] ?? t.role}</td><td>{t.weekTotal ? `${t.weekDone} of ${t.weekTotal} done` : "No goals set"}</td><td>{t.monthTotal ? `${t.monthDone} of ${t.monthTotal} done` : "No tasks set"}</td></tr>)}
          </tbody></table></div> : <p className="m-0 text-sm text-fg-muted">No staff below your role yet.</p>}
        </Card>
      ) : null}
    </>
  );
}
