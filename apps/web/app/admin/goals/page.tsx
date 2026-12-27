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
type GoalListText = { empty: string; confirmRemove: string; reopen: string; done: string; remove: string; onDay: (day: string) => string; setForYou: string };

function GoalList({ goals, empty, confirmRemove, reopen, done, remove, onDay, setForYou }: GoalListText & { goals: GoalView[] }) {
  if (!goals.length) return <p className="m-0 text-sm text-fg-muted">{empty}</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {goals.map((g) => (
        <li key={g.id} className="flex flex-wrap items-center gap-2 text-sm">
          <ActionForm action={toggleGoalAction} submitLabel={g.done ? reopen : done} className="inline">
            <input type="hidden" name="goalId" value={g.id} /><input type="hidden" name="done" value={g.done ? "0" : "1"} />
          </ActionForm>
          <span className={g.done ? "line-through opacity-60" : ""}>{g.title}</span>
          {g.plannedDay ? <span className="text-xs text-fg-muted">{onDay(g.plannedDay)}</span> : null}
          {g.assigned ? <span className="rounded border px-1.5 text-xs">{setForYou}</span> : null}
          {!g.done ? <ActionForm action={removeGoalAction} submitLabel={remove} confirm={confirmRemove} className="inline"><input type="hidden" name="goalId" value={g.id} /></ActionForm> : null}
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
  const roles = [...new Set(p.team.map((m) => m.role))];
  const roleName = (r: string) => t(`role_${r}`);
  const text: GoalListText = { empty: "", confirmRemove: t("confirmRemoveGoal"), reopen: t("glReopen"), done: t("glDone"), remove: t("glRemove"), onDay: (day) => t("glOnDay", { day }), setForYou: t("glSetForYou") };
  const list = (goals: GoalView[], empty = "") => <GoalList {...text} goals={goals} empty={empty} />;
  const form = (period: "WEEK" | "MONTH") => (
    <ActionForm action={addGoalAction} submitLabel={t("glAdd")}>
      <input type="hidden" name="period" value={period} />
      <Input name="title" placeholder={period === "WEEK" ? t("glPhWeek") : t("glPhMonth")} required minLength={3} maxLength={140} />
      <select name="periodKey" defaultValue="">
        <option value="">{period === "WEEK" ? t("glThisWeek") : t("glThisMonth")}</option>
        <option value={period === "WEEK" ? p.nextWeekKey : p.nextMonthKey}>{period === "WEEK" ? t("glNextWeek") : t("glNextMonth")}</option>
      </select>
      <Input name="plannedDay" type="date" min={p.today} aria-label={t("glPlannedDay")} />
      {p.canAssign ? (
        <select name="target" defaultValue="me" aria-label={t("glFor")}>
          <option value="me">{t("glForMe")}</option>
          {roles.map((r) => <option key={r} value={`role:${r}`}>{t("glEveryone", { role: roleName(r) })}</option>)}
          {p.team.map((m) => <option key={m.membershipId} value={`member:${m.membershipId}`}>{m.name} ({roleName(m.role)})</option>)}
        </select>
      ) : null}
    </ActionForm>
  );
  return (
    <>
      <PageHeading title={t("glTitle")} description={t("glDesc")} />
      {p.prompt === "ASK" ? <Notice tone="error">{t("glAskNotice")}</Notice> : null}
      {p.prompt === "REMIND" ? <Notice tone="error">{t("glRemindNotice")}</Notice> : null}
      {p.dueToday.length ? <Card className="mb-4"><h2 className="m-0 mb-2 text-base font-semibold">{t("glToday")}</h2>{list(p.dueToday)}</Card> : null}
      <Card className="mb-4">
        <h2 className="m-0 mb-2 text-base font-semibold">{t("glWeekHead", { week: p.weekKey })}</h2>
        {list(p.week, t("glNoWeek"))}
        {p.nextWeek.length ? <><h3 className="mb-1 mt-3 text-sm font-semibold">{t("glNextWeek")}</h3>{list(p.nextWeek)}</> : null}
        <div className="mt-3">{form("WEEK")}</div>
      </Card>
      <Card className="mb-4">
        <h2 className="m-0 mb-2 text-base font-semibold">{t("glMonthHead", { month: p.monthKey })}</h2>
        {list(p.month, t("glNoMonth"))}
        {p.nextMonth.length ? <><h3 className="mb-1 mt-3 text-sm font-semibold">{t("glNextMonth")}</h3>{list(p.nextMonth)}</> : null}
        <div className="mt-3">{form("MONTH")}</div>
      </Card>
      {p.lastYear.done.length ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">{t("glLastYear", { week: p.lastYear.weekKey })}</h2>
          <ul className="m-0 pl-5 text-sm">{p.lastYear.done.map((g) => <li key={g.id}>{g.title}{g.note ? <span className="text-fg-muted"> — {g.note}</span> : null}</li>)}</ul>
        </Card>
      ) : null}
      {p.canAssign ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">{t("glTeam")}</h2>
          <p className="m-0 mb-2 text-xs text-fg-muted">{t("glTeamHelp")}</p>
          {p.team.length ? <div className="overflow-x-auto"><table><thead><tr><th>{t("glPerson")}</th><th>{t("glRole")}</th><th>{t("glWeekCol")}</th><th>{t("glMonthCol")}</th></tr></thead><tbody>
            {p.team.map((m) => <tr key={m.membershipId}><td>{m.name}</td><td>{roleName(m.role)}</td><td>{m.weekTotal ? t("glDoneOf", { done: m.weekDone, total: m.weekTotal }) : t("glNoGoalsSet")}</td><td>{m.monthTotal ? t("glDoneOf", { done: m.monthDone, total: m.monthTotal }) : t("glNoTasksSet")}</td></tr>)}
          </tbody></table></div> : <p className="m-0 text-sm text-fg-muted">{t("glNoTeam")}</p>}
        </Card>
      ) : null}
    </>
  );
}
