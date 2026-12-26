import Link from "next/link";
import { APPLICATION_STATUSES, can, nextStatuses } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { resolveActiveMembership } from "@/server/auth";
import { listApplications } from "@/server/admissions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { changeStatusAction, convertApplicationAction, createApplicationAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function AdmissionsPage(props: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const sp = await props.searchParams;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  if (!can(actor.role, "admissions:write")) return <Card><p className="m-0 text-sm text-fg-muted">{t("aplNoView")}</p></Card>;
  const label = (s: string) => t(`aplS_${s}`);
  const canDecide = can(actor.role, "admissions:decide");
  const data = await listApplications(actor, { status: sp.status, page: Number(sp.page) || 1 });
  const active = APPLICATION_STATUSES.includes(sp.status as never) ? sp.status : "";

  return (
    <>
      <PageHeading title={t("admissions")} description={t("aplDesc")} />
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("aplNew")}</h2>
        <ActionForm action={createApplicationAction} submitLabel={t("aplAdd")}>
          <label>{t("aplFirst")}<Input name="firstName" maxLength={60} required /></label>
          <label>{t("aplFamily")}<Input name="lastName" maxLength={60} /></label>
          <label>{t("aplDob")}<Input name="dateOfBirth" type="date" /></label>
          <label>{t("genderOptional")}<Select name="gender" defaultValue=""><option value="">—</option><option value="MALE">{t("genderMale")}</option><option value="FEMALE">{t("genderFemale")}</option></Select></label>
          <label>{t("aplClass")}
            <Select name="gradeLevelId" required defaultValue=""><option value="" disabled>{t("schChoose")}</option>{data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </label>
          <label>{t("aplGuardian")}<Input name="guardianName" maxLength={100} required /></label>
          <label>{t("aplMobile")}<Input name="phone" inputMode="tel" placeholder="01XXXXXXXXX" required /></label>
          <label>{t("aplRelation")}<Input name="relationship" defaultValue={t("aplFather")} maxLength={30} /></label>
          <label>{t("aplEmail")}<Input name="email" type="email" /></label>
          <label className="wide">{t("aplNote")}<Input name="note" maxLength={500} /></label>
        </ActionForm>
      </Card>

      <Card>
        <nav className="mb-3 flex flex-wrap gap-2 text-sm" aria-label={t("aplFilter")}>
          <Link className={!active ? "font-bold text-brand" : "text-fg-muted"} href="/admin/admissions">{t("aplAll")}</Link>
          {APPLICATION_STATUSES.map((s) => (
            <Link key={s} className={active === s ? "font-bold text-brand" : "text-fg-muted"} href={`/admin/admissions?status=${s}`}>{label(s)} ({data.counts[s] ?? 0})</Link>
          ))}
        </nav>
        {data.applications.length === 0 ? <p className="m-0 text-sm text-fg-muted">{t("aplNoneHere")}</p> : (
          <ul className="m-0 grid list-none gap-3 p-0">
            {data.applications.map((a) => {
              const moves = (nextStatuses(a.status) as string[]).filter((s) => canDecide || (s !== "ACCEPTED" && s !== "REJECTED"));
              return (
                <li key={a.id} className="grid gap-2 rounded-xl border border-line p-3">
                  <p className="m-0 flex flex-wrap items-center gap-2"><strong>{a.name}</strong><Badge>{label(a.status)}</Badge><span className="text-sm text-fg-muted">{a.className} · {a.at}</span></p>
                  <p className="m-0 text-sm text-fg-muted">{a.guardian} · {a.phone}{a.note ? ` · ${a.note}` : ""}{a.reason ? t("aplReason", { reason: a.reason }) : ""}</p>
                  {a.studentId ? <Link className="text-sm font-semibold text-brand" href={`/admin/students/${a.studentId}`}>{t("aplOpenStudent")}</Link> : null}
                  {moves.length ? (
                    <ActionForm action={changeStatusAction} submitLabel={t("aplUpdate")} className="grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-end [&_label]:grid [&_label]:gap-1 [&_label]:text-sm [&_label]:font-medium">
                      <input type="hidden" name="applicationId" value={a.id} />
                      <label>{t("aplMoveTo")}<Select name="status" defaultValue={moves[0]}>{moves.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select></label>
                      <label>{t("aplMoveReason")}<Input name="reason" maxLength={300} /></label>
                    </ActionForm>
                  ) : null}
                  {a.status === "ACCEPTED" ? (
                    <ActionForm action={convertApplicationAction} submitLabel={t("aplCreateStudent")} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end [&_label]:grid [&_label]:gap-1 [&_label]:text-sm [&_label]:font-medium">
                      <input type="hidden" name="applicationId" value={a.id} />
                      <label>{t("aplStudentNumber")}<Input name="studentNumber" maxLength={30} required /></label>
                      <label>{t("aplSectionOpt")}<Select name="sectionId" defaultValue=""><option value="">{t("aplEnrolLater")}</option>{a.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
                    </ActionForm>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {data.applications.length === data.pageSize ? <p className="mt-3 text-sm"><Link className="font-semibold text-brand" href={`/admin/admissions?${active ? `status=${active}&` : ""}page=${data.page + 1}`}>{t("aplNextPage")}</Link></p> : null}
      </Card>
    </>
  );
}
