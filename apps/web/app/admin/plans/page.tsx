import Link from "next/link";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { requirePermission } from "@/server/auth";
import { getPlansPage } from "@/server/plans";
import { addYearGoalAction, pushPlanAction, savePlanAction, yearGoalStatusAction } from "./actions";

export const dynamic = "force-dynamic";
const STATUS: Record<string, string> = { DRAFT: "Draft", ON_BOARD: "On the front board", CLOSED: "Closed" };
const bar = (p: { percent: number; done: number; total: number; remaining: number }) => p.total ? `${p.percent}% (${p.done} of ${p.total} done, ${p.remaining} left)` : "No goals handed out yet";
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleString("en", { month: "long", year: "numeric", timeZone: "UTC" });

export default async function PlansPage(props: { searchParams: Promise<{ year?: string }> }) {
  const sp = await props.searchParams;
  const actor = await requirePermission("plans:work");
  await connectDb();
  const p = await getPlansPage(actor, sp.year);
  if (!p) return <><PageHeading title="Plans" description="" /><Card className="mb-4"><Notice tone="error">Create an academic year first (Institution setup).</Notice></Card></>;
  return (
    <>
      <PageHeading title="Yearly goals and monthly plans" description={p.canSet ? "Set the goals for the year, plan every month, then push a plan to the front board. Vice principals hand its goals to teachers." : "Plans the founders and principals pushed to the front board. Open one to hand goals to your team."} />
      {p.years.length > 1 ? <form method="get" className="mb-3 flex gap-2 print:hidden"><select name="year" defaultValue={p.year.id}>{p.years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select><button type="submit" className="rounded-md border px-3 py-1 text-sm">Show</button></form> : null}
      {p.canSet && p.gaps.length ? <Notice tone="error">{p.gaps.length} month(s) of {p.year.name} still have no plan: {p.gaps.slice(0, 6).map(monthName).join(", ")}{p.gaps.length > 6 ? "…" : ""}.</Notice> : null}

      {!p.canSet ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">On the front board</h2>
          {p.board.length ? <ul className="m-0 flex list-none flex-col gap-2 p-0">{p.board.map((b) => <li key={b.id}><Link href={`/admin/plans/${b.id}`}>{monthName(b.month)}: {b.title}</Link> <span className="text-xs text-fg-muted">{bar(b.progress)}</span></li>)}</ul> : <p className="m-0 text-sm text-fg-muted">Nothing on the board yet.</p>}
        </Card>
      ) : (
        <>
          <Card className="mb-4">
            <h2 className="m-0 mb-2 text-base font-semibold">Yearly goals ({p.year.name})</h2>
            {p.yearGoals.length ? <div className="overflow-x-auto"><table><thead><tr><th>Goal</th><th>Plans</th><th>Progress</th><th /></tr></thead><tbody>
              {p.yearGoals.map((g) => (
                <tr key={g.id}><td><b>{g.title}</b>{g.description ? <div className="text-xs text-fg-muted">{g.description}</div> : null}</td><td>{g.plans}</td><td>{g.status === "ACHIEVED" ? "Achieved" : bar(g.progress)}</td>
                  <td><ActionForm action={yearGoalStatusAction} submitLabel={g.status === "ACHIEVED" ? "Reopen" : "Mark achieved"} className="inline"><input type="hidden" name="goalId" value={g.id} /><input type="hidden" name="version" value={g.version} /><input type="hidden" name="status" value={g.status === "ACHIEVED" ? "OPEN" : "ACHIEVED"} /></ActionForm></td></tr>
              ))}
            </tbody></table></div> : <p className="m-0 text-sm text-fg-muted">No yearly goals yet. Add the long-term goals for this year first.</p>}
            <div className="mt-3"><ActionForm action={addYearGoalAction} submitLabel="Add yearly goal">
              <input type="hidden" name="yearId" value={p.year.id} />
              <Input name="title" placeholder="Long-term goal for the year" required minLength={3} maxLength={140} />
              <Input name="description" placeholder="Why it matters (optional)" maxLength={1000} />
            </ActionForm></div>
          </Card>
          <Card className="mb-4">
            <h2 className="m-0 mb-2 text-base font-semibold">Month by month</h2>
            <div className="flex flex-col gap-4">
              {p.months.map(({ month, plan }) => (
                <div key={month} className="rounded-md border p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-sm"><b>{monthName(month)}</b>
                    <span className="text-xs text-fg-muted">{plan ? `${STATUS[plan.status]} · ${bar(plan.progress)}` : "No plan yet"}</span>
                    {plan ? <Link href={`/admin/plans/${plan.id}`}>Open</Link> : null}
                    {plan?.status === "DRAFT" ? <ActionForm action={pushPlanAction} submitLabel="Push to front board" className="inline"><input type="hidden" name="planId" value={plan.id} /></ActionForm> : null}
                  </div>
                  {plan?.status === "CLOSED" ? <p className="m-0 text-sm">{plan.title}</p> : (
                    <ActionForm action={savePlanAction} submitLabel={plan ? "Save changes" : "Save plan"}>
                      <input type="hidden" name="yearId" value={p.year.id} /><input type="hidden" name="month" value={month} />
                      {plan ? <input type="hidden" name="version" value={plan.version} /> : null}
                      <Input name="title" defaultValue={plan?.title ?? ""} placeholder="Plan title, e.g. Exam month" required minLength={3} maxLength={140} />
                      <Input name="summary" defaultValue={plan?.summary ?? ""} placeholder="What must happen this month (optional)" maxLength={2000} />
                      <select name="yearGoalId" defaultValue={plan?.yearGoalId ?? ""}><option value="">Not linked to a yearly goal</option>{p.yearGoals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>
                    </ActionForm>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
    </>
  );
}
