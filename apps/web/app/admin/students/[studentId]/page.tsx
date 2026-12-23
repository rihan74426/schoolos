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
import { addGuardianAction, createGuardianInviteAction, setGuardianConsentAction, enrollStudentAction, setStudentStatusAction, updateStudentAction } from "../actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function StudentDetailPage(props: { params: Promise<{ studentId: string }> }) {
  const params = await props.params;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  if (!can(actor.role, "student:read")) {
    return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">Your role cannot view students.</p></Card>;
  }
  await connectDb();
  const [profile, sections] = await Promise.all([getStudentProfile(actor, params.studentId), listCurrentSections(actor)]);
  if (!profile) {
    return <Card className="mb-4"><h2 className="m-0 text-base font-semibold">Student not found</h2><Link className="text-sm font-semibold text-brand" href="/admin/students">← Back to students</Link></Card>;
  }
  const { student, guardians, enrollments } = profile;
  const canWrite = can(actor.role, "student:write");
  const canInviteGuardian = can(actor.role, "guardian:invite");
  const sectionLabel = new Map(sections.map((s) => [s.id, s.label]));

  return (
    <>
      <PageHeading title={`${student.firstName} ${student.lastName}`.trim()} description={`Student ID ${student.studentNumber} · ${student.status.toLowerCase()}`} />
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        {can(actor.role, "fees:read") ? <Link className="font-semibold text-brand" href={`/admin/finance/fees/students/${String(student._id)}`}>{t("linkFees")}</Link> : null}
        {can(actor.role, "hifz:read") ? <Link className="font-semibold text-brand" href={`/admin/hifz/${String(student._id)}`}>{t("linkHifz")}</Link> : null}
      </p>
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">Details</h2>
        <p className="text-xs">Date of birth: {student.dateOfBirth ? new Date(student.dateOfBirth).toISOString().slice(0, 10) : "—"}</p>
        <p className="text-xs">Current section: {student.sectionId ? sectionLabel.get(String(student.sectionId)) ?? "Previous year" : "Not enrolled"}</p>
        {canWrite && student.status === "ACTIVE" && sections.length ? (
          <ActionForm action={enrollStudentAction} submitLabel="Save section">
            <input type="hidden" name="studentId" value={String(student._id)} />
            <label>Enroll / transfer to<Select name="sectionId" required defaultValue={student.sectionId ? String(student.sectionId) : ""}>
              <option value="" disabled>Choose…</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select></label>
          </ActionForm>
        ) : null}
      </Card>

      {canWrite ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">Edit student</h2>
          <ActionForm action={updateStudentAction} submitLabel="Save changes">
            <input type="hidden" name="studentId" value={String(student._id)} />
            <label>First name<Input name="firstName" required maxLength={60} defaultValue={student.firstName} /></label>
            <label>Family name (optional)<Input name="lastName" maxLength={60} defaultValue={student.lastName} /></label>
            <label>Date of birth<Input type="date" name="dateOfBirth" defaultValue={student.dateOfBirth ? new Date(student.dateOfBirth).toISOString().slice(0, 10) : ""} /></label>
            <label>{t("genderOptional")}<Select name="gender" defaultValue={student.gender ?? ""}><option value="">—</option><option value="MALE">{t("genderMale")}</option><option value="FEMALE">{t("genderFemale")}</option></Select></label>
          </ActionForm>
          <ActionForm action={setStudentStatusAction} submitLabel={student.status === "ACTIVE" ? "Withdraw student" : "Reactivate student"} className={inlineForm}>
            <input type="hidden" name="studentId" value={String(student._id)} />
            <input type="hidden" name="status" value={student.status === "ACTIVE" ? "WITHDRAWN" : "ACTIVE"} />
          </ActionForm>
          {student.status === "ACTIVE" ? <Notice tone="hint">Withdrawing removes the student from class rosters. Records and history are kept.</Notice> : <Notice tone="hint">Reactivating does not restore a class. Enroll the student again afterwards.</Notice>}
        </Card>
      ) : null}

      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">Guardians</h2>
        {guardians.length ? (
          <div className="overflow-x-auto"><table><thead><tr><th>Name</th><th>Relationship</th><th>Mobile</th><th>SMS alerts</th>{canInviteGuardian ? <th>Portal</th> : null}</tr></thead><tbody>
            {guardians.map((g) => {
              const link = g.studentLinks.find((l) => String(l.studentId) === String(student._id));
              return <tr key={String(g._id)}><td>{g.fullName}{link?.isPrimary ? <Badge> primary</Badge> : null}</td><td>{link?.relationship}</td><td>{g.phone ?? "—"}</td><td>{g.consent?.sms ? <Badge>on</Badge> : <span className="m-0 text-sm text-fg-muted">off</span>}{canWrite && g.phone ? (
                <ActionForm action={setGuardianConsentAction} submitLabel={g.consent?.sms ? "Turn off" : "Guardian agreed: turn on"} className={inlineForm}>
                  <input type="hidden" name="studentId" value={String(student._id)} /><input type="hidden" name="guardianId" value={String(g._id)} /><input type="hidden" name="sms" value={g.consent?.sms ? "false" : "true"} />
                  {g.consent?.sms ? null : (
                    <Select name="source" required defaultValue="" aria-label="How the guardian agreed">
                      <option value="" disabled>How did they agree?</option>
                      <option value="VERBAL">Verbally</option><option value="WRITTEN_FORM">Signed form</option><option value="SMS_REPLY">SMS reply</option><option value="OTHER">Other</option>
                    </Select>
                  )}
                </ActionForm>) : null}</td>
                {canInviteGuardian ? <td>{g.loginActive ? <Badge>has login</Badge> : <InviteForm action={createGuardianInviteAction} hidden={{ guardianId: String(g._id) }} submitLabel="Portal link" />}</td> : null}</tr>;
            })}
          </tbody></table></div>
        ) : <EmptyState title="No guardian linked yet." />}
        {canWrite ? (
          <ActionForm action={addGuardianAction} submitLabel="Link guardian">
            <input type="hidden" name="studentId" value={String(student._id)} />
            <label>Guardian name<Input name="guardianName" required maxLength={100} /></label>
            <label>Mobile<Input name="guardianPhone" required inputMode="tel" placeholder="01XXXXXXXXX" /></label>
            <label>Relationship<Input name="guardianRelationship" maxLength={30} placeholder="Mother" /></label>
          </ActionForm>
        ) : null}
      </Card>

      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">Enrollment history</h2>
        {enrollments.length ? (
          <ul className={plainList}>{enrollments.map((e) => <li key={String(e._id)}>{e.startsOn} — {sectionLabel.get(String(e.sectionId)) ?? "Earlier section"} ({e.status.toLowerCase()})</li>)}</ul>
        ) : <p className="m-0 text-xs text-fg-muted">No enrollments yet.</p>}
        <Link className="text-sm font-semibold text-brand" href="/admin/students">← Back to students</Link>
      </Card>
    </>
  );
}
