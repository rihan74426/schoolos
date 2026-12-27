import Link from "next/link";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { requirePermission } from "@/server/auth";
import { getPromotionSheet } from "@/server/promotion";
import { applyPromotionAction } from "../actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function PromotionSectionPage(props: { params: Promise<{ sectionId: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { sectionId } = await props.params;
  const t = makeT(await getMessages());
  const { from, to } = await props.searchParams;
  const actor = await requirePermission("promotion:manage");
  await connectDb();
  const r = await getPromotionSheet(actor, from, to, sectionId);
  if (!r.ok) return <><PageHeading title={t("psTitle")} description="" /><Card className="mb-4"><Notice tone="error">{r.error}</Notice></Card></>;
  const s = r.sheet;
  const options = s.isLastGrade ? ["GRADUATE", "RETAIN", "WITHDRAW"] : ["PROMOTE", "RETAIN", "WITHDRAW"];
  return (
    <>
      <PageHeading title={`${s.section.grade} ${s.section.name}: ${s.fromYear} → ${s.toYear}`} description={s.resultFrom ? t("psSuggest", { name: s.resultFrom }) : t("psNoResult")} />
      <p><Link href={`/admin/promotion?from=${from}&to=${to}`}>{t("psBack")}</Link></p>
      <Card className="mb-4">
        {!s.students.length ? <p className="m-0 text-sm text-fg-muted">{t("psAllMoved")}</p> : (
          <ActionForm action={applyPromotionAction} submitLabel={t("psApply")}>
            <input type="hidden" name="fromYearId" value={from} /><input type="hidden" name="toYearId" value={to} /><input type="hidden" name="sectionId" value={sectionId} />
            <div className="flex flex-wrap gap-3">
              {!s.isLastGrade ? <label className="flex flex-col gap-1 text-sm">{t("psPromoteTo")}
                <select name="promoteSectionId" defaultValue={s.promoteTargets[0]?.id ?? ""}><option value="">—</option>{s.promoteTargets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label> : null}
              <label className="flex flex-col gap-1 text-sm">{t("psRetainTo")}
                <select name="retainSectionId" defaultValue={s.retainTargets.find((x) => x.name === s.section.name)?.id ?? s.retainTargets[0]?.id ?? ""}><option value="">—</option>{s.retainTargets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            </div>
            {!s.isLastGrade && !s.promoteTargets.length ? <Notice tone="error">{t("psNoNext")}</Notice> : null}
            <div className="overflow-x-auto"><table><thead><tr><th>{t("psRoll")}</th><th>{t("psName")}</th><th>{t("psResult")}</th><th>{t("psDecision")}</th></tr></thead><tbody>
              {s.students.map((st) => (
                <tr key={st.studentId}><td>{st.studentNumber}</td><td>{st.name}</td>
                  <td>{st.passed === null ? t("psNoRes") : st.passed ? t("psPassed") : t("psNotPassed")}</td>
                  <td><select name={`decision_${st.studentId}`} defaultValue={st.suggestion ?? ""} required><option value="" disabled>{t("psChoose")}</option>{options.map((o) => <option key={o} value={o}>{t(`psDecision_${o}`)}</option>)}</select></td></tr>
              ))}
            </tbody></table></div>
          </ActionForm>
        )}
      </Card>
    </>
  );
}
