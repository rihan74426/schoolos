import Link from "next/link";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { requirePermission } from "@/server/auth";
import { getPromotionSheet } from "@/server/promotion";
import { applyPromotionAction } from "../actions";

export const dynamic = "force-dynamic";
const LABEL: Record<string, string> = { PROMOTE: "Promote", RETAIN: "Retain (repeat class)", GRADUATE: "Graduate", WITHDRAW: "Withdraw" };

export default async function PromotionSectionPage(props: { params: Promise<{ sectionId: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { sectionId } = await props.params;
  const { from, to } = await props.searchParams;
  const actor = await requirePermission("promotion:manage");
  await connectDb();
  const r = await getPromotionSheet(actor, from, to, sectionId);
  if (!r.ok) return <><PageHeading title="Promotion" description="" /><Card className="mb-4"><Notice tone="error">{r.error}</Notice></Card></>;
  const s = r.sheet;
  const options = s.isLastGrade ? ["GRADUATE", "RETAIN", "WITHDRAW"] : ["PROMOTE", "RETAIN", "WITHDRAW"];
  return (
    <>
      <PageHeading title={`${s.section.grade} ${s.section.name}: ${s.fromYear} → ${s.toYear}`} description={s.resultFrom ? `Suggestions come from the published result of "${s.resultFrom}". Check them; you decide.` : "No published result found for this class, so every student needs your decision."} />
      <p><Link href={`/admin/promotion?from=${from}&to=${to}`}>← Sections</Link></p>
      <Card className="mb-4">
        {!s.students.length ? <p className="m-0 text-sm text-fg-muted">Everyone in this section has been moved.</p> : (
          <ActionForm action={applyPromotionAction} submitLabel="Apply to this section">
            <input type="hidden" name="fromYearId" value={from} /><input type="hidden" name="toYearId" value={to} /><input type="hidden" name="sectionId" value={sectionId} />
            <div className="flex flex-wrap gap-3">
              {!s.isLastGrade ? <label className="flex flex-col gap-1 text-sm">Promoted students go to
                <select name="promoteSectionId" defaultValue={s.promoteTargets[0]?.id ?? ""}><option value="">—</option>{s.promoteTargets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label> : null}
              <label className="flex flex-col gap-1 text-sm">Retained students go to
                <select name="retainSectionId" defaultValue={s.retainTargets.find((t) => t.name === s.section.name)?.id ?? s.retainTargets[0]?.id ?? ""}><option value="">—</option>{s.retainTargets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
            </div>
            {!s.isLastGrade && !s.promoteTargets.length ? <Notice tone="error">The new year has no section for the next class yet. Create it first.</Notice> : null}
            <div className="overflow-x-auto"><table><thead><tr><th>Roll</th><th>Name</th><th>Result</th><th>Decision</th></tr></thead><tbody>
              {s.students.map((st) => (
                <tr key={st.studentId}><td>{st.studentNumber}</td><td>{st.name}</td>
                  <td>{st.passed === null ? "No result" : st.passed ? "Passed" : "Not passed"}</td>
                  <td><select name={`decision_${st.studentId}`} defaultValue={st.suggestion ?? ""} required><option value="" disabled>Choose…</option>{options.map((o) => <option key={o} value={o}>{LABEL[o]}</option>)}</select></td></tr>
              ))}
            </tbody></table></div>
          </ActionForm>
        )}
      </Card>
    </>
  );
}
