import Link from "next/link";
import { notFound } from "next/navigation";
import { findCategory } from "@/lib/settings-areas";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { dataTable, inlineForm, mutedSm, plainList, subNav, subNavLink, tableWrap } from "@/lib/form-classes";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { clerkClient } from "@clerk/nextjs/server";
import { can, gradingPresets, invitableRoles } from "@schoolos/core";
import { connectDb, GradingScheme, Institution, Staff } from "@schoolos/db";
import { InviteForm } from "@/components/admin/invite-form";
import { listPendingInvitations } from "@/server/invitations";
import { PageHeading } from "@/components/admin/page-heading";
import { ActionForm } from "@/components/admin/action-form";
import { resolveActiveMembership } from "@/server/auth";
import { getInstitutionPolicy } from "@/server/policy";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { logoStatus } from "@/server/logo";
import { listStructure } from "@/server/structure";
import { listSubjects } from "@/server/subjects";
import { inviteLabels } from "@/lib/invite-labels";
import {
  assignTeacherAction,
  createSubjectAction,
  mapSubjectAction,
  setSubjectCoreAction,
  unmapSubjectAction,
  createGradeLevelAction,
  setDepartmentAction,
  uploadLogoAction,
  removeLogoAction,
  saveBrandingAction,
  createGradingSchemeAction,
  createSectionAction,
  createInviteAction,
  createYearAction,
  revokeInviteAction,
  endAssignmentAction,
  setCurrentYearAction,
  updateRulesAction,
  saveAdmissionsFormAction,
} from "./actions";

type Policy = {
  attendance: { minimumAttendancePercent: number; flagBelowPercent: number; correctionWindowHours?: number; requireFullRoster?: boolean };
  fees: { lateFee: { mode: string; flatMinor?: number; percent?: number; graceDays?: number; capPercent?: number } };
  gradingSchemeKey: string;
};

// Emails are shown only to roles that manage structure; everyone else sees names or a short id.
async function teacherNames(ids: string[], allowEmail: boolean) {
  const names = new Map<string, string>();
  if (!ids.length) return names;
  try {
    const client = await clerkClient();
    const { data } = await client.users.getUserList({ userId: ids, limit: 100 });
    for (const u of data) {
      names.set(u.id, [u.firstName, u.lastName].filter(Boolean).join(" ") || (allowEmail ? u.primaryEmailAddress?.emailAddress : undefined) || u.id);
    }
  } catch {
    /* fall back to short ids */
  }
  return names;
}

export async function SettingsCategory({ category: categorySlug }: { category: string }) {
  const t = makeT(await getMessages());
  const category = findCategory(categorySlug);
  if (!category) notFound();
  const show = (id: string) => (category.sections as readonly string[]).includes(id);
  const actor = await resolveActiveMembership();
  if (!can(actor.role, "structure:read")) {
    return (
      <>
        <PageHeading title={t("stTitle")} description={t("stViewDesc")} />
        <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("stNoView")}</p></Card>
      </>
    );
  }
  await connectDb();
  const canStructure = can(actor.role, "structure:write");
  const canAssign = can(actor.role, "teaching:assign");
  const canPolicy = can(actor.role, "policy:write");
  const canInvite = can(actor.role, "staff:invite");

  // Each category loads only what its own sections draw, so /settings/branding does not read classes, staff or invitations.
  const needs = (...ids: string[]) => ids.some(show);
  const lazy = <T,>(on: boolean, load: () => Promise<T>, empty: T): Promise<T> => (on ? load() : Promise.resolve(empty));
  const emptyStructure = { years: [], gradeLevels: [], sections: [], assignments: [], teachers: [] } as unknown as Awaited<ReturnType<typeof listStructure>>;
  const emptySubjects = { subjects: [], levels: [], mappings: [] } as unknown as Awaited<ReturnType<typeof listSubjects>>;
  const wantsTeachers = needs("teaching");
  const [slug, data, policyDoc, schemes, subjectData] = await Promise.all([
    lazy(needs("public-form"), async () => ((await Institution.findOne({ _id: actor.institutionId }, "slug").lean()) as unknown as { slug?: string } | null)?.slug ?? "", ""),
    lazy(needs("years", "classes", "teaching"), () => listStructure(actor.institutionId), emptyStructure),
    lazy(needs("branding", "public-form", "rules"), () => getInstitutionPolicy(actor.institutionId), null),
    lazy(needs("rules", "grading"), async () => (await GradingScheme.find({ institutionId: actor.institutionId, status: "ACTIVE" }).sort({ name: 1 }).lean()) as unknown as Array<{ key: string; name: string; isDefault: boolean }>, []),
    lazy(needs("subjects", "teaching"), () => listSubjects(actor.institutionId), emptySubjects),
  ]);
  const subjectName = new Map(subjectData.subjects.map((x) => [x.id, x.name]));
  const [names, staffRows, invites] = await Promise.all([
    lazy(wantsTeachers, () => teacherNames(data.teachers.map((t) => t.clerkUserId), canStructure), new Map<string, string>()),
    lazy(wantsTeachers, async () => (await Staff.find({ institutionId: actor.institutionId, membershipId: { $in: data.teachers.map((t) => t._id) } }).lean()) as unknown as Array<{ membershipId: unknown; fullName: string }>, []),
    canInvite && show("staff") ? listPendingInvitations(actor.institutionId) : Promise.resolve([]),
  ]);
  const staffName = new Map(staffRows.map((r) => [String(r.membershipId), r.fullName]));
  const levelName = new Map(data.gradeLevels.map((g) => [String(g._id), g.name]));
  const yearName = new Map(data.years.map((y) => [String(y._id), y.name]));
  const sectionLabel = new Map(data.sections.map((s) => [String(s._id), `${levelName.get(String(s.gradeLevelId)) ?? "?"} – ${s.name} (${yearName.get(String(s.academicYearId)) ?? "?"})`]));
  const teacherLabel = new Map(data.teachers.map((tc) => [String(tc._id), staffName.get(String(tc._id)) ?? names.get(tc.clerkUserId) ?? t("stTeacherFallback", { id: tc.clerkUserId.slice(-6) })]));
  const policy = policyDoc?.policy as Policy | undefined;
  const logo = canPolicy && show("branding") ? await logoStatus(actor.institutionId) : null;
  const late = policy?.fees.lateFee;

  return (
    <>
      <PageHeading title={t(`stCat_${category.slug}_title`)} description={t(`stCat_${category.slug}_desc`)} />
      <p className="m-0 mb-4 text-sm"><Link href="/admin/settings" className="font-semibold text-brand">{t("stBackAll")}</Link></p>
      {show("years") ? (
      <Card className="mb-4 scroll-mt-16" id="years">
        <h2 className="m-0 text-base font-semibold">{t("stYears")}</h2>
        {data.years.length ? (
          <div className={tableWrap}><table className={dataTable}><thead><tr><th>{t("feeName")}</th><th>{t("stColDates")}</th><th>{t("feeStatus")}</th>{canStructure ? <th /> : null}</tr></thead><tbody>
            {data.years.map((y) => (
              <tr key={String(y._id)}><td>{y.name}</td><td>{y.startsOn} → {y.endsOn}</td><td>{y.isCurrent ? <Badge>{t("stCurrent")}</Badge> : "—"}</td>
                {canStructure ? <td>{y.isCurrent ? null : <ActionForm action={setCurrentYearAction} submitLabel={t("stMakeCurrent")} className={inlineForm}><input type="hidden" name="yearId" value={String(y._id)} /></ActionForm>}</td> : null}</tr>
            ))}</tbody></table></div>
        ) : <EmptyState title={t("stNoYear")} />}
        {canStructure ? (
          <ActionForm action={createYearAction} submitLabel={t("stAddYear")}>
            <label>{t("feeName")}<Input name="name" required maxLength={40} placeholder="2026" /></label>
            <label>{t("sylStarts")}<Input type="date" name="startsOn" required /></label>
            <label>{t("sylEnds")}<Input type="date" name="endsOn" required /></label>
            <label className="check"><input type="checkbox" name="makeCurrent" /> {t("stMakeCurrent")}</label>
          </ActionForm>
        ) : null}
      </Card>
      ) : null}

      {show("classes") ? (
      <Card className="mb-4 scroll-mt-16" id="classes">
        <h2 className="m-0 text-base font-semibold">{t("stClasses")}</h2>
        <p className={mutedSm}>{data.gradeLevels.length ? data.gradeLevels.map((g) => g.name).join(" · ") : t("stNoClasses")}</p>
        {data.sections.length ? <ul className={plainList}>{data.sections.map((s) => <li key={String(s._id)}>{sectionLabel.get(String(s._id))}</li>)}</ul> : null}
        {canStructure ? (<>
          <ActionForm action={createGradeLevelAction} submitLabel={t("stAddClass")}>
            <label>{t("stClassName")}<Input name="name" required maxLength={60} placeholder={t("stClassNamePh")} /></label>
            <label>{t("stOrder")}<Input type="number" name="sortOrder" min={0} defaultValue={data.gradeLevels.length + 1} /></label>
            <label>{t("stDeptOpt")}<Input name="department" maxLength={40} placeholder={t("stDeptPh")} /></label>
          </ActionForm>
          {data.gradeLevels.length ? (
            <ActionForm action={setDepartmentAction} submitLabel={t("stSaveDept")}>
              <label>{t("feeClass")}<Select name="gradeLevelId" required>{data.gradeLevels.map((g) => <option key={String(g._id)} value={String(g._id)}>{g.name}{g.department ? ` (${g.department})` : ""}</option>)}</Select></label>
              <label>{t("stDeptBlank")}<Input name="department" maxLength={40} /></label>
            </ActionForm>
          ) : null}
          {data.years.length && data.gradeLevels.length ? (
            <ActionForm action={createSectionAction} submitLabel={t("stAddSection")}>
              <label>{t("stYear")}<Select name="academicYearId" required>{data.years.map((y) => <option key={String(y._id)} value={String(y._id)}>{y.name}</option>)}</Select></label>
              <label>{t("feeClass")}<Select name="gradeLevelId" required>{data.gradeLevels.map((g) => <option key={String(g._id)} value={String(g._id)}>{g.name}</option>)}</Select></label>
              <label>{t("schSection")}<Input name="name" required maxLength={40} placeholder="A" /></label>
            </ActionForm>
          ) : <Notice tone="hint">{t("stNeedYearClass")}</Notice>}
        </>) : null}
      </Card>
      ) : null}

      {canInvite && show("staff") ? (
        <Card className="mb-4 scroll-mt-16" id="staff">
          <h2 className="m-0 text-base font-semibold">{t("stInviteStaff")}</h2>
          <p className={mutedSm}>{t("stInviteHelp")}</p>
          <InviteForm action={createInviteAction} roles={invitableRoles(actor.role)} submitLabel={t("invCreate")} labels={inviteLabels(t, invitableRoles(actor.role))} />
          {invites.length ? (
            <div className={tableWrap}><table className={dataTable}><thead><tr><th>{t("stColRole")}</th><th>{t("cmColNote")}</th><th>{t("stColExpires")}</th><th /></tr></thead><tbody>
              {invites.map((i) => (
                <tr key={String(i._id)}><td>{t(`role_${i.role}`)}</td><td>{i.inviteeNote ?? "—"}</td><td>{new Date(i.expiresAt).toISOString().slice(0, 10)}</td>
                  <td><ActionForm action={revokeInviteAction} submitLabel={t("stRevoke")} confirm={t("confirmRevokeInvite")} className={inlineForm}><input type="hidden" name="invitationId" value={String(i._id)} /></ActionForm></td></tr>
              ))}</tbody></table></div>
          ) : null}
        </Card>
      ) : null}

      {show("subjects") ? (
      <Card className="mb-4 scroll-mt-16" id="subjects">
        <h2 className="m-0 text-base font-semibold">{t("stSubjects")}</h2>
        <p className={mutedSm}>{t("stSubjectsHelp")}</p>
        {subjectData.subjects.length ? (
          <div className={tableWrap}><table className={dataTable}><thead><tr><th>{t("stColCode")}</th><th>{t("stColSubject")}</th><th>{t("stColCore")}</th>{canStructure ? <th /> : null}</tr></thead><tbody>
            {subjectData.subjects.map((x) => (
              <tr key={x.id}><td>{x.code}</td><td>{x.name}</td><td>{x.isCore ? t("stYes") : t("stNo")}</td>
                {canStructure ? <td><ActionForm action={setSubjectCoreAction} submitLabel={x.isCore ? t("stMakeNotCore") : t("stMakeCore")} className={inlineForm}><input type="hidden" name="subjectId" value={x.id} /><input type="hidden" name="isCore" value={x.isCore ? "0" : "1"} /></ActionForm></td> : null}</tr>
            ))}</tbody></table></div>
        ) : <EmptyState title={t("stNoSubjects")} />}
        {canStructure ? (
          <ActionForm action={createSubjectAction} submitLabel={t("stAddSubject")}>
            <label>{t("stCode")}<Input name="code" required maxLength={12} placeholder={t("stCodePh")} /></label>
            <label>{t("feeName")}<Input name="name" required maxLength={60} placeholder={t("stSubjectPh")} /></label>
            <label className="check"><input type="checkbox" name="isCore" /> {t("stCoreSubject")}</label>
          </ActionForm>
        ) : null}
        <h3 className="mb-2 mt-4 text-sm font-semibold">{t("stSubjectsPerClass")}</h3>
        {subjectData.levels.map((l) => {
          const rows = subjectData.mappings.filter((m) => m.gradeLevelId === l.id);
          return (
            <div key={l.id}>
              <strong className="mt-2 block text-sm">{l.name}</strong>
              {rows.length ? <ul className={plainList}>{rows.map((m) => (
                <li key={m.id}>{t("stFullMarksLine", { name: subjectName.get(m.subjectId) ?? "?", n: m.defaultMaxMarks })}
                  {canStructure ? <ActionForm action={unmapSubjectAction} submitLabel={t("stRemove")} className={inlineForm}><input type="hidden" name="gradeLevelId" value={l.id} /><input type="hidden" name="subjectId" value={m.subjectId} /></ActionForm> : null}</li>
              ))}</ul> : <p className={mutedSm}>{t("stNoMapped")}</p>}
            </div>
          );
        })}
        {canStructure && subjectData.levels.length && subjectData.subjects.length ? (
          <ActionForm action={mapSubjectAction} submitLabel={t("stAddToClass")}>
            <label>{t("feeClass")}<Select name="gradeLevelId" required>{subjectData.levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></label>
            <label>{t("stColSubject")}<Select name="subjectId" required>{subjectData.subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></label>
            <label>{t("stFullMarks")}<Input name="defaultMaxMarks" type="number" min={1} max={1000} defaultValue={100} /></label>
          </ActionForm>
        ) : null}
      </Card>
      ) : null}

      {show("teaching") ? (
      <Card className="mb-4 scroll-mt-16" id="teaching">
        <h2 className="m-0 text-base font-semibold">{t("stTeaching")}</h2>
        <p className={mutedSm}>{t("stTeachingHelp")}</p>
        {data.assignments.length ? (
          <div className={tableWrap}><table className={dataTable}><thead><tr><th>{t("stColTeacher")}</th><th>{t("schSection")}</th><th>{t("stColSubject")}</th>{canAssign ? <th /> : null}</tr></thead><tbody>
            {data.assignments.map((a) => (
              <tr key={String(a._id)}><td>{teacherLabel.get(String(a.membershipId)) ?? t("stUnknown")}</td><td>{sectionLabel.get(String(a.sectionId)) ?? t("stUnknown")}</td><td>{a.subjectId ? subjectName.get(String(a.subjectId)) ?? t("stUnknown") : t("stClassTeacher")}</td>
                {canAssign ? <td><ActionForm action={endAssignmentAction} submitLabel={t("stEnd")} className={inlineForm}><input type="hidden" name="assignmentId" value={String(a._id)} /></ActionForm></td> : null}</tr>
            ))}</tbody></table></div>
        ) : <EmptyState title={t("stNoAssign")} />}
        {canAssign ? (
          data.teachers.length && data.sections.length ? (
            <ActionForm action={assignTeacherAction} submitLabel={t("stAssign")}>
              <label>{t("stColTeacher")}<Select name="membershipId" required>{data.teachers.map((tc) => <option key={String(tc._id)} value={String(tc._id)}>{teacherLabel.get(String(tc._id))}</option>)}</Select></label>
              <label>{t("schSection")}<Select name="sectionId" required>{data.sections.map((s) => <option key={String(s._id)} value={String(s._id)}>{sectionLabel.get(String(s._id))}</option>)}</Select></label>
              <label>{t("stColSubject")}<Select name="subjectId"><option value="">{t("stClassTeacherAtt")}</option>{subjectData.subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></label>
            </ActionForm>
          ) : <Notice tone="hint">{t("stNeedTeacher")}</Notice>
        ) : null}
      </Card>
      ) : null}

      {show("branding") ? (
      <Card className="mb-4 scroll-mt-16" id="branding">
        <h2 className="m-0 text-base font-semibold">{t("stBranding")}</h2>
        {canPolicy && policyDoc ? (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- authenticated same-origin route, not an optimizable remote image */}
              {logo ? <img src={`/api/logo?v=${logo.sha256.slice(0, 12)}`} alt={t("stLogoAlt")} className="h-16 w-16 rounded-lg border border-line object-contain" /> : <p className="m-0 text-sm text-fg-muted">{t("stNoLogo")}</p>}
              {logo ? <p className="m-0 text-sm text-fg-muted">{logo.width}×{logo.height}px · {Math.round(logo.size / 1024)} KB</p> : null}
            </div>
            <ActionForm action={uploadLogoAction} submitLabel={logo ? t("stReplaceLogo") : t("stUploadLogo")}>
              <label>{t("stLogoFile")}<Input type="file" name="logo" accept="image/png,image/jpeg" required /></label>
            </ActionForm>
            {logo ? <ActionForm action={removeLogoAction} submitLabel={t("stRemoveLogo")} confirm={t("confirmRemoveLogo")}><span className="text-sm text-fg-muted">{t("stLogoTextOnly")}</span></ActionForm> : null}
            <ActionForm action={saveBrandingAction} submitLabel={t("stSavePlacement")}>
              <input type="hidden" name="version" value={policyDoc.version} />
              <label>{t("stDefaultPrint")}
                <Select name="logoPlacement" defaultValue={(policy as unknown as { branding?: { logoPlacement?: string } }).branding?.logoPlacement ?? "TOP"}>
                  <option value="TOP">{t("stPlaceTop")}</option><option value="WATERMARK">{t("stPlaceWm")}</option><option value="BOTH">{t("schLogoBoth")}</option><option value="NONE">{t("stPlaceNone")}</option>
                </Select>
              </label>
            </ActionForm>
            <p className="m-0 text-sm text-fg-muted">{t("stBrandNote")}</p>
          </div>
        ) : <p className="m-0 text-sm text-fg-muted">{t("stOnlyOwnersLogo")}</p>}
      </Card>
      ) : null}

      {show("public-form") ? (
      <Card className="mb-4 scroll-mt-16" id="public-form">
        <h2 className="m-0 text-base font-semibold">{t("stPublicForm")}</h2>
        {canPolicy && policyDoc ? (
          <ActionForm action={saveAdmissionsFormAction} submitLabel={t("stSave")}>
            <input type="hidden" name="version" value={policyDoc.version} />
            {(() => {
              const f = (policy as unknown as { admissions?: { publicForm?: { enabled?: boolean; dailyLimit?: number } } }).admissions?.publicForm;
              return (
                <>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={f?.enabled ?? false} /> {t("stAcceptApps", { slug })}</label>
                  <label>{t("stDailyLimit")}<Input type="number" name="dailyLimit" min={1} max={500} defaultValue={f?.dailyLimit ?? 50} required /></label>
                </>
              );
            })()}
            <p className="m-0 text-sm text-fg-muted">{t("stPublicNote")}</p>
          </ActionForm>
        ) : <p className="m-0 text-sm text-fg-muted">{t("stOnlyOwnersThis")}</p>}
      </Card>
      ) : null}

      {show("rules") ? (
      <Card className="mb-4 scroll-mt-16" id="rules">
        <h2 className="m-0 text-base font-semibold">{t("stRules")}</h2>
        {policy && policyDoc ? (
          canPolicy ? (
            <ActionForm action={updateRulesAction} submitLabel={t("stSaveRules")}>
              <input type="hidden" name="version" value={policyDoc.version} />
              <label>{t("stDefaultScheme")}<Select name="gradingSchemeKey" defaultValue={policy.gradingSchemeKey}>{schemes.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</Select></label>
              <label>{t("stMinAtt")}<Input type="number" name="minimumAttendancePercent" min={0} max={100} step="any" defaultValue={policy.attendance.minimumAttendancePercent} required /></label>
              <label>{t("stFlagBelow")}<Input type="number" name="flagBelowPercent" min={0} max={100} step="any" defaultValue={policy.attendance.flagBelowPercent} required /></label>
              <label>{t("stCorrWindow")}<Input type="number" name="correctionWindowHours" min={0} max={8760} defaultValue={policy.attendance.correctionWindowHours ?? 48} required /></label>
              <label className="check"><input type="checkbox" name="requireFullRoster" defaultChecked={policy.attendance.requireFullRoster ?? true} /> {t("stRequireRoster")}</label>
              <label>{t("feeLateFee")}<Select name="lateMode" defaultValue={late?.mode ?? "NONE"}><option value="NONE">{t("feeModeNone")}</option><option value="FLAT">{t("feeModeFlat")}</option><option value="PERCENT_PER_DAY">{t("feeModePct")}</option></Select></label>
              <label>{t("stLateAmount")}<Input type="number" name="lateAmount" min={0} step="any" defaultValue={late?.mode === "FLAT" ? (late.flatMinor ?? 0) / 100 : late?.percent ?? 0} /></label>
              <label>{t("feeGraceDays")}<Input type="number" name="graceDays" min={0} defaultValue={late?.graceDays ?? 0} /></label>
              <label>{t("stCapPct")}<Input type="number" name="capPercent" min={0} max={100} defaultValue={late?.capPercent ?? 100} /></label>
            </ActionForm>
          ) : <p className="m-0 text-sm text-fg-muted">{t("stOnlyOwnersRules")}</p>
        ) : <EmptyState title={t("stNoRules")} />}
      </Card>
      ) : null}

      {show("grading") ? (
      <Card className="mb-4 scroll-mt-16" id="grading">
        <h2 className="m-0 text-base font-semibold">{t("stGrading")}</h2>
        <p className={mutedSm}>{t("stGradingList", { list: schemes.map((s) => s.name + (s.isDefault ? t("stDefaultTag") : "")).join(" · ") || t("stNone"), presets: Object.values(gradingPresets).map((p) => p.name).join(", ") })}</p>
        {canPolicy ? (
          <ActionForm action={createGradingSchemeAction} submitLabel={t("stSaveScheme")}>
            <label>{t("stSchemeName")}<Input name="name" required maxLength={80} placeholder={t("stSchemePh")} /></label>
            <label>{t("stPassMark")}<Input type="number" name="passPercent" min={0} max={100} step="any" required defaultValue={33} /></label>
            <label>{t("stFailLabel")}<Input name="failLabel" maxLength={20} defaultValue="F" /></label>
            <label className="wide">{t("stBands")}<Textarea name="bands" rows={6} required defaultValue={"A+ 80 5\nA 70 4\nB 60 3"} /></label>
            <label className="check"><input type="checkbox" name="makeDefault" /> {t("stMakeDefault")}</label>
          </ActionForm>
        ) : null}
      </Card>
      ) : null}
    </>
  );
}
