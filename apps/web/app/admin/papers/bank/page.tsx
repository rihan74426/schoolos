import { can, QUESTION_KINDS } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { resolveActiveMembership } from "@/server/auth";
import { paperChoices } from "@/server/papers";
import { listBank } from "@/server/question-bank";
import { formatItems, type Kind } from "@/lib/paper-text";
import { archiveQuestionAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function BankPage(props: { searchParams: Promise<{ gradeLevelId?: string; subjectId?: string; kind?: string; q?: string }> }) {
  const sp = await props.searchParams;
  const actor = await resolveActiveMembership();
  await connectDb();
  const choices = await paperChoices(actor);
  const rows = sp.gradeLevelId && sp.subjectId ? await listBank(actor, { gradeLevelId: sp.gradeLevelId, subjectId: sp.subjectId, kind: sp.kind, search: sp.q }) : null;
  const approver = can(actor.role, "papers:approve");
  return (
    <>
      <PageHeading title="Question bank" description="Questions from approved papers. Pick them inside a draft with “Add from question bank”." />
      <Card className="mb-4">
        <form method="get" className="grid gap-3 md:grid-cols-5 md:items-end">
          <label className="grid gap-1 text-sm font-medium">Class<Select name="gradeLevelId" defaultValue={sp.gradeLevelId ?? ""} required><option value="">Choose…</option>{choices.levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></label>
          <label className="grid gap-1 text-sm font-medium">Subject<Select name="subjectId" defaultValue={sp.subjectId ?? ""} required><option value="">Choose…</option>{choices.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
          <label className="grid gap-1 text-sm font-medium">Type<Select name="kind" defaultValue={sp.kind ?? ""}><option value="">All</option>{QUESTION_KINDS.map((k: string) => <option key={k} value={k}>{k}</option>)}</Select></label>
          <label className="grid gap-1 text-sm font-medium">Search<Input name="q" defaultValue={sp.q ?? ""} maxLength={100} /></label>
          <Button type="submit">Show</Button>
        </form>
      </Card>
      <Card>
        {rows === null ? <p className="m-0 text-sm text-fg-muted">Choose a class and subject.</p>
          : rows.length === 0 ? <p className="m-0 text-sm text-fg-muted">No questions found, or you cannot write papers for this subject.</p>
          : (
            <ul className="m-0 grid list-none gap-3 p-0">
              {rows.map((r) => (
                <li key={r.id} className="grid gap-1 border-b border-border pb-3 text-sm last:border-0">
                  <span className="text-xs font-bold uppercase text-fg-muted">{r.kind} · {r.lang}</span>
                  <pre className="m-0 whitespace-pre-wrap font-[inherit]">{formatItems(r.kind as Kind, [r.item as never])}</pre>
                  {approver ? <ActionForm action={archiveQuestionAction} submitLabel="Remove" className="flex"><input type="hidden" name="id" value={r.id} /></ActionForm> : null}
                </li>
              ))}
            </ul>
          )}
      </Card>
    </>
  );
}
