import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { dataTable, tableWrap } from "@/lib/form-classes";
import { resolveActiveMembership } from "@/server/auth";
import { listSectionHifz, hifzSettings } from "@/server/hifz";
import { getInstitutionPolicy } from "@/server/policy";
import { listCurrentSections } from "@/server/students";
import { saveHifzPolicyAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function HifzPage(props: { searchParams: Promise<{ section?: string }> }) {
  const { section } = await props.searchParams;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  if (!can(actor.role, "hifz:read")) return <Card><p className="m-0 text-sm text-fg-muted">{t("hzNoAccess")}</p></Card>;
  const sections = await listCurrentSections(actor);
  const chosen = sections.find((s) => s.id === section)?.id ?? "";
  const data = chosen ? await listSectionHifz(actor, chosen) : null;
  const canConfigure = can(actor.role, "settings:write");
  const [settings, policyDoc] = canConfigure ? await Promise.all([hifzSettings(actor.institutionId), getInstitutionPolicy(actor.institutionId)]) : [null, null];

  return (
    <>
      <PageHeading title={t("hzTitle")} description={t("hzDesc")} />
      <Card className="mb-4">
        <form method="get" className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
          <label className="grid gap-1 text-sm font-medium text-fg">{t("hzClass")}
            <Select name="section" defaultValue={chosen}>
              <option value="">{t("hzChoose")}</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </label>
          <Button type="submit">{t("hzOpen")}</Button>
        </form>
      </Card>

      {data ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("hzToday", { day: data.today })}</h2>
          {data.students.length === 0 ? <p className="m-0 text-sm text-fg-muted">{t("hzNoStudents")}</p> : (
            <div className={tableWrap}>
              <table className={dataTable}>
                <thead><tr><th scope="col">{t("hzRoll")}</th><th scope="col">{t("hzName")}</th><th scope="col">{t("hzPages")}</th><th scope="col">{t("hzParasDone")}</th><th scope="col">{t("hzLastSabaq")}</th><th scope="col">{t("hzTodayCol")}</th></tr></thead>
                <tbody>
                  {data.students.map((s) => (
                    <tr key={s.id}>
                      <td>{s.number}</td>
                      <td><Link className="font-semibold text-brand" href={`/admin/hifz/${s.id}`}>{s.name}</Link></td>
                      <td>{s.pages}</td>
                      <td>{s.parasDone}</td>
                      <td>{s.last ? t("hzParaPage", { para: s.last.para, page: s.last.page }) : "—"}</td>
                      <td><div className="flex flex-wrap gap-1">{s.today.length ? s.today.map((k) => <Badge key={k}>{t(`hzKind_${k}`)}</Badge>) : <span className="text-fg-muted">—</span>}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {canConfigure && settings && policyDoc ? (
        <Card>
          <h2 className="m-0 text-base font-semibold">{t("hzSettings")}</h2>
          <ActionForm action={saveHifzPolicyAction} submitLabel={t("hzSave")}>
            <input type="hidden" name="version" value={policyDoc.version} />
            <label>{t("hzPagesPara")}<Input name="pagesPerPara" type="number" min={1} max={40} defaultValue={settings.pagesPerPara} required /></label>
            <label>{t("hzSabqiDays")}<Input name="sabqiDays" type="number" min={1} max={30} defaultValue={settings.sabqiDays} required /></label>
            <label>{t("hzManzilCycle")}<Input name="manzilCycleDays" type="number" min={1} max={60} defaultValue={settings.manzilCycleDays} required /></label>
          </ActionForm>
        </Card>
      ) : null}
    </>
  );
}
