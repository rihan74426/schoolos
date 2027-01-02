import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { inlineForm, plainList } from "@/lib/form-classes";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { resolveActiveMembership } from "@/server/auth";
import { getStudentProfile, listCurrentSections } from "@/server/students";
import { InviteForm } from "@/components/admin/invite-form";
import { inviteLabels } from "@/lib/invite-labels";
import { addGuardianAction, createGuardianInviteAction, setGuardianAlertLocaleAction, setGuardianConsentAction, enrollStudentAction, setStudentStatusAction, updateStudentAction } from "../actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function StudentDetailPage(props: { params: Promise<{ studentId: string }> }) {
  const params = await props.params;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  if (!can(actor.role, "student:read")) {
    return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("stuNoAccess")}</p></Card>;
  }
  await connectDb();
  const [profile, sections] = await Promise.all([getStudentProfile(actor, params.studentId), listCurrentSections(actor)]);
  if (!profile) {
    return <Card className="mb-4"><h2 className="m-0 text-base font-semibold">{t("stpNotFound")}</h2><Link className="text-sm font-semibold text-brand" href="/admin/students">{t("stpBack")}</Link></Card>;
  }
  const { student, guardians, enrollments } = profile;
  const canWrite = can(actor.role, "student:write");
  const canInviteGuardian = can(actor.role, "guardian:invite");
  const sectionLabel = new Map(sections.map((s) => [s.id, s.label]));

  return (
    <>
      <PageHeading title={`${student.firstName} ${student.lastName}`.trim()} description={t("stpSub", { id: student.studentNumber, status: t(`gStatus_${student.status}`) })} />
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        {can(actor.role, "fees:read") ? <Link className="font-semibold text-brand" href={`/admin/finance/fees/students/${String(student._id)}`}>{t("linkFees")}</Link> : null}
        {can(actor.role, "hifz:read") ? <Link className="font-semibold text-brand" href={`/admin/hifz/${String(student._id)}`}>{t("linkHifz")}</Link> : null}
      </p>
      <nav aria-label={t("stpDetails")} className="mb-4 flex flex-wrap gap-2 text-sm font-semibold">
        {[["details", t("stpDetails")], ["guardians", t("stpGuardians")], ...(canWrite ? [["edit", t("stpEdit")]] : []), ["history", t("stpHistory")]].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-3 text-brand">{label}</a>
        ))}
      </nav>
      <Card id="details" className="mb-4 scroll-mt-20">
        <h2 className="m-0 text-base font-semibold">{t("stpDetails")}</h2>
        <p className="text-xs">{t("stpDob", { v: student.dateOfBirth ? new Date(student.dateOfBirth).toISOString().slice(0, 10) : "—" })}</p>
        <p className="text-xs">{t("stpSection", { v: student.sectionId ? sectionLabel.get(String(student.sectionId)) ?? t("stpPrevYear") : t("stuNotEnrolled") })}</p>
        {canWrite && student.status === "ACTIVE" && sections.length ? (
          <ActionForm action={enrollStudentAction} submitLabel={t("stpSaveSection")}>
            <input type="hidden" name="studentId" value={String(student._id)} />
            <label>{t("stpEnrollTo")}<Select name="sectionId" required defaultValue={student.sectionId ? String(student.sectionId) : ""}>
              <option value="" disabled>{t("stpChoose")}</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select></label>
          </ActionForm>
        ) : null}
      </Card>

      {canWrite ? (
        <Card id="edit" className="mb-4 scroll-mt-20">
          <details>
          <summary className="min-h-11 cursor-pointer text-base font-semibold">{t("stpEdit")}</summary>
          <ActionForm action={updateStudentAction} submitLabel={t("stpSaveChanges")}>
            <input type="hidden" name="studentId" value={String(student._id)} />
            <label>{t("stuFirstName")}<Input name="firstName" required maxLength={60} defaultValue={student.firstName} /></label>
            <label>{t("stuFamilyName")}<Input name="lastName" maxLength={60} defaultValue={student.lastName} /></label>
            <label>{t("stuDob")}<Input type="date" name="dateOfBirth" defaultValue={student.dateOfBirth ? new Date(student.dateOfBirth).toISOString().slice(0, 10) : ""} /></label>
            <label>{t("genderOptional")}<Select name="gender" defaultValue={student.gender ?? ""}><option value="">—</option><option value="MALE">{t("genderMale")}</option><option value="FEMALE">{t("genderFemale")}</option></Select></label>
          </ActionForm>
          <ActionForm action={setStudentStatusAction} submitLabel={student.status === "ACTIVE" ? t("stpWithdraw") : t("stpReactivate")} className={inlineForm}>
            <input type="hidden" name="studentId" value={String(student._id)} />
            <input type="hidden" name="status" value={student.status === "ACTIVE" ? "WITHDRAWN" : "ACTIVE"} />
          </ActionForm>
          {student.status === "ACTIVE" ? <Notice tone="hint">{t("stpWithdrawHint")}</Notice> : <Notice tone="hint">{t("stpReactivateHint")}</Notice>}
          </details>
        </Card>
      ) : null}

      <Card id="guardians" className="mb-4 scroll-mt-20">
        <h2 className="m-0 text-base font-semibold">{t("stpGuardians")}</h2>
        {guardians.length ? (
          <div className="overflow-x-auto"><table><thead><tr><th>{t("stpName")}</th><th>{t("stuRelationship")}</th><th>{t("stpMobile")}</th><th>{t("stpSmsAlerts")}</th>{canInviteGuardian ? <th>{t("stpPortal")}</th> : null}</tr></thead><tbody>
            {guardians.map((g) => {
              const link = g.studentLinks.find((l) => String(l.studentId) === String(student._id));
              return <tr key={String(g._id)}><td>{g.fullName}{link?.isPrimary ? <Badge> {t("stpPrimary")}</Badge> : null}</td><td>{link?.relationship}</td><td>{g.phone ?? "—"}</td><td>{g.consent?.sms ? <Badge>{t("stpOn")}</Badge> : <span className="m-0 text-sm text-fg-muted">{t("stpOff")}</span>}{canWrite && g.phone ? (
                <ActionForm action={setGuardianConsentAction} submitLabel={g.consent?.sms ? t("stpTurnOff") : t("stpTurnOn")} className={inlineForm}>
                  <input type="hidden" name="studentId" value={String(student._id)} /><input type="hidden" name="guardianId" value={String(g._id)} /><input type="hidden" name="sms" value={g.consent?.sms ? "false" : "true"} />
                  {g.consent?.sms ? null : (
                    <Select name="source" required defaultValue="" aria-label={t("stpHowAgreedLabel")}>
                      <option value="" disabled>{t("stpHowAgreed")}</option>
                      <option value="VERBAL">{t("stpVerbal")}</option><option value="WRITTEN_FORM">{t("stpWritten")}</option><option value="SMS_REPLY">{t("stpSmsReply")}</option><option value="OTHER">{t("stpOther")}</option>
                    </Select>
                  )}
                </ActionForm>) : null}{canWrite ? (
                <details className="mt-1"><summary className="min-h-11 cursor-pointer text-xs font-semibold text-brand">{t("stpLangLabel")}</summary>
                <ActionForm action={setGuardianAlertLocaleAction} submitLabel={t("stpLangSave")} className={inlineForm}>
                  <input type="hidden" name="studentId" value={String(student._id)} /><input type="hidden" name="guardianId" value={String(g._id)} />
                  <Select name="locale" defaultValue={(g as { alertLocale?: string }).alertLocale ?? ""} aria-label={t("stpLangLabel")}>
                    <option value="">{t("stpLangSchool")}</option><option value="en">{t("stpLangEn")}</option><option value="bn">{t("stpLangBn")}</option>
                  </Select>
                </ActionForm></details>) : null}</td>
                {canInviteGuardian ? <td>{g.loginActive ? <Badge>{t("stpHasLogin")}</Badge> : <InviteForm action={createGuardianInviteAction} hidden={{ guardianId: String(g._id) }} submitLabel={t("stpPortalLink")} labels={inviteLabels(t)} />}</td> : null}</tr>;
            })}
          </tbody></table></div>
        ) : <EmptyState title={t("stpNoGuardian")} />}
        {canWrite ? (
          <ActionForm action={addGuardianAction} submitLabel={t("stpLinkGuardian")}>
            <input type="hidden" name="studentId" value={String(student._id)} />
            <label>{t("stpGuardianName")}<Input name="guardianName" required maxLength={100} /></label>
            <label>{t("stpMobile")}<Input name="guardianPhone" required inputMode="tel" placeholder="01XXXXXXXXX" /></label>
            <label>{t("stuRelationship")}<Input name="guardianRelationship" maxLength={30} placeholder={t("stpMother")} /></label>
          </ActionForm>
        ) : null}
      </Card>

      <Card id="history" className="mb-4 scroll-mt-20">
        <h2 className="m-0 text-base font-semibold">{t("stpHistory")}</h2>
        {enrollments.length ? (
          <ul className={plainList}>{enrollments.map((e) => <li key={String(e._id)}>{e.startsOn} — {sectionLabel.get(String(e.sectionId)) ?? t("stpEarlier")} ({t(`enr_${e.status}`)})</li>)}</ul>
        ) : <p className="m-0 text-xs text-fg-muted">{t("stpNoEnroll")}</p>}
        <Link className="text-sm font-semibold text-brand" href="/admin/students">{t("stpBack")}</Link>
      </Card>
    </>
  );
}
