import { Card } from "@/components/ui/card";
import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { StatusBadge } from "@/components/admin/status-badge";
import { resolveActiveMembership } from "@/server/auth";
import { getResults } from "@/server/results";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function ResultsPage(props: { params: Promise<{ examId: string }> }) {
  const params = await props.params;
  const actor = await resolveActiveMembership();
  await connectDb();
  const t = makeT(await getMessages());
  if (!can(actor.role, "exams:read")) return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("resNoAccess")}</p></Card>;
  const r = await getResults(actor, params.examId);
  if (!r) return <><PageHeading title={t("resTitle")} description="" /><Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("resNotPublished")}</p></Card></>;
  const passed = r.results.filter((x) => x.passed).length;
  return (
    <>
      <PageHeading title={t("resHeading", { exam: r.exam.name })} description={t("resMeta", { cls: r.exam.className, v: r.version, date: r.publishedAt.slice(0, 10), passed, total: r.results.length })} />
      <p className="flex flex-wrap items-center gap-3"><Link href={`/admin/exams/${r.exam.id}`}>{t("resBackExam")}</Link><a className="font-semibold text-brand" href={`/admin/exams/${r.exam.id}/marksheet`}>{t("resMarksheet")}</a></p>
      <Card className="mb-4">
        <div className="overflow-x-auto"><table className="table-cards"><thead><tr><th>{t("resSection")}</th><th>{t("stuId")}</th><th>{t("stuStudent")}</th><th>{t("resTotal")}</th><th>%</th><th>{t("resGrade")}</th><th>{t("resGpa")}</th><th>{t("resResult")}</th><th /></tr></thead><tbody>
          {r.results.map((x) => (
            <tr key={x.studentId}><td data-label={t("resSection")}>{x.section}</td><td data-label={t("stuId")}>{x.studentNumber}</td><td data-label={t("stuStudent")}><strong>{can(actor.role, "student:read") ? <Link className="text-brand" href={`/admin/students/${x.studentId}`}>{x.name}</Link> : x.name}</strong></td><td data-label={t("resTotal")}>{x.totalMarks}/{x.totalMax}</td><td data-label="%">{x.percent}</td><td data-label={t("resGrade")}>{x.grade}</td><td data-label={t("resGpa")}>{x.gpa ?? "—"}</td>
              <td data-label={t("resResult")}><StatusBadge status={x.passed ? "PASS" : "FAIL"} />{x.overridden ? t("resDecision") : ""}{!x.passed && Array.isArray(x.failedSubjects) && x.failedSubjects.length ? `: ${(x.failedSubjects as string[]).join(", ")}` : ""}</td>
              <td data-label=""><Link className="font-semibold text-brand" href={`/admin/exams/${r.exam.id}/report/${x.studentId}`}>{t("resReportCard")}</Link></td></tr>
          ))}
        </tbody></table></div>
      </Card>
    </>
  );
}
