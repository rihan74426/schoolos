import { Notice } from "@/components/ui/notice";
import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Pager } from "@/components/admin/pager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { resolveActiveMembership } from "@/server/auth";
import { listCurrentSections, listStudents } from "@/server/students";
import { createStudentAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function StudentsPage(props: { searchParams: Promise<{ q?: string; section?: string; status?: string; page?: string }> }) {
  const searchParams = await props.searchParams;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  if (!can(actor.role, "student:read")) {
    return <Card><p className="m-0 text-sm text-fg-muted">{t("stuNoAccess")}</p></Card>;
  }
  await connectDb();
  const canWrite = can(actor.role, "student:write");
  const q = searchParams.q ?? "";
  const [list, sections] = await Promise.all([
    listStudents(actor, { q, sectionId: searchParams.section, status: searchParams.status, page: Number(searchParams.page) || 1 }),
    listCurrentSections(actor),
  ]);
  const sectionLabel = new Map(sections.map((s) => [s.id, s.label]));
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const link = (page: number) => `/admin/students?${new URLSearchParams({ ...(q ? { q } : {}), ...(searchParams.section ? { section: searchParams.section } : {}), ...(searchParams.status ? { status: searchParams.status } : {}), page: String(page) })}`;

  return (
    <>
      <PageHeading title={t("students")} description={t("stuSub")} />
      <Card className="mb-4 grid gap-4">
        <div className="flex items-center justify-between gap-2"><CardTitle>{t("stuDirectory")}</CardTitle><Badge>{t("stuCount", { n: list.total })}</Badge></div>
        <form method="get" className="grid gap-3 md:grid-cols-[1fr_1fr_160px_auto] md:items-end">
          <label className="grid gap-1 text-sm font-medium text-fg">{t("stuSearchLabel")}<Input name="q" defaultValue={q} maxLength={60} placeholder={t("stuSearchPh")} /></label>
          <label className="grid gap-1 text-sm font-medium text-fg">{t("stuSection")}
            <Select name="section" defaultValue={searchParams.section ?? ""}>
              <option value="">{t("stuAll")}</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-fg">{t("stuStatus")}
            <Select name="status" defaultValue={searchParams.status ?? "ACTIVE"}>
              <option value="ACTIVE">{t("gStatus_ACTIVE")}</option><option value="WITHDRAWN">{t("gStatus_WITHDRAWN")}</option><option value="all">{t("stuAll")}</option>
            </Select>
          </label>
          <Button type="submit">{t("stuSearch")}</Button>
        </form>
        {list.rows.length ? (
          <div className="overflow-x-auto"><table className="table-cards">
            <thead><tr><th>{t("stuStudent")}</th><th>{t("stuId")}</th><th>{t("stuSection")}</th><th>{t("stuStatus")}</th></tr></thead>
            <tbody>
              {list.rows.map((s) => (
                <tr key={String(s._id)}>
                  <td data-label={t("stuStudent")}><Link className="font-semibold text-brand" href={`/admin/students/${String(s._id)}`}>{`${s.firstName} ${s.lastName ?? ""}`.trim()}</Link></td>
                  <td data-label={t("stuId")}>{s.studentNumber}</td>
                  <td data-label={t("stuSection")}>{s.sectionId ? sectionLabel.get(String(s.sectionId)) ?? "—" : <Badge tone="warn">{t("stuNotEnrolled")}</Badge>}</td>
                  <td data-label={t("stuStatus")}><Badge tone={s.status === "ACTIVE" ? "ok" : "muted"}>{t(`gStatus_${s.status}`)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : (
          <EmptyState title={q || searchParams.section ? t("stuNoMatch") : t("stuNone")}>
            {q || searchParams.section ? t("stuNoMatchHint") : t("stuNoneHint")}
          </EmptyState>
        )}
        <Pager page={list.page} pages={pages} href={link} />
        {can(actor.role, "student:export") ? <a className="text-sm font-semibold text-brand" href={`/admin/students/export?${new URLSearchParams({ ...(searchParams.section ? { section: searchParams.section } : {}), ...(searchParams.q?.trim() ? { q: searchParams.q.trim() } : {}), status: searchParams.status ?? "ACTIVE" })}`} download>{t("stuExportCsv")}</a> : null}
      </Card>

      {canWrite ? (
        <Card className="mb-4">
          <div className="flex items-center justify-between"><h2 className="m-0 text-base font-semibold">{t("stuAdd")}</h2><Link className="text-sm font-semibold text-brand" href="/admin/students/import">{t("stuImport")}</Link></div>
          <ActionForm action={createStudentAction} submitLabel={t("stuAddBtn")}>
            <label>{t("stuNumber")}<Input name="studentNumber" required maxLength={30} /></label>
            <label>{t("stuSection")}<Select name="sectionId" defaultValue=""><option value="">{t("stuEnrollLater")}</option>{sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></label>
            <label>{t("stuFirstName")}<Input name="firstName" required maxLength={60} /></label>
            <label>{t("stuFamilyName")}<Input name="lastName" maxLength={60} /></label>
            <label>{t("stuDob")}<Input type="date" name="dateOfBirth" /></label>
            <label>{t("genderOptional")}<Select name="gender" defaultValue=""><option value="">—</option><option value="MALE">{t("genderMale")}</option><option value="FEMALE">{t("genderFemale")}</option></Select></label>
            <label>{t("stuGuardianName")}<Input name="guardianName" maxLength={100} /></label>
            <label>{t("stuGuardianPhone")}<Input name="guardianPhone" inputMode="tel" placeholder="01XXXXXXXXX" /></label>
            <label>{t("stuRelationship")}<Input name="guardianRelationship" maxLength={30} placeholder={t("stuRelPh")} /></label>
          </ActionForm>
          {sections.length === 0 ? <Notice tone="hint">{t("stuNoSections")}</Notice> : null}
        </Card>
      ) : null}
    </>
  );
}
