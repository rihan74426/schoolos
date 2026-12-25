import { connectDb, Institution } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { resolveActiveMembership } from "@/server/auth";
import { getStaffProfile } from "@/server/staff";
import { saveProfileAction } from "../welcome/actions";

export const dynamic = "force-dynamic";

/** Every staff role edits its own profile here; the membership comes from the session, never the form. */
export default async function ProfilePage(props: { searchParams: Promise<{ saved?: string }> }) {
  const searchParams = await props.searchParams;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  const [school, profile] = await Promise.all([
    Institution.findOne({ _id: actor.institutionId }).select("name").lean() as unknown as Promise<{ name: string } | null>,
    getStaffProfile(actor.institutionId, actor.membershipId),
  ]);
  return (
    <>
      <PageHeading title={t("prfTitle")} description={t("prfSub")} />
      {searchParams.saved ? <Notice tone="hint">{t("prfSaved")}</Notice> : null}
      <Card className="mb-4 grid max-w-xl gap-3">
        <p className="m-0 text-sm"><span className="text-fg-muted">{t("prfSchool")}: </span><strong>{school?.name ?? ""}</strong></p>
        <p className="m-0 text-sm"><span className="text-fg-muted">{t("prfRole")}: </span><strong>{t(`role_${actor.role}`)}</strong></p>
        <ActionForm action={saveProfileAction} submitLabel={t("prfSave")}>
          <input type="hidden" name="back" value="profile" />
          <label>{t("prfFullName")}<Input name="fullName" required minLength={2} maxLength={100} defaultValue={profile?.fullName ?? ""} autoComplete="name" /></label>
          <label>{t("prfPhone")}<Input name="phone" required inputMode="tel" placeholder="01XXXXXXXXX" defaultValue={profile?.phone ?? ""} autoComplete="tel" /></label>
          <label>{t("prfDesignation")}<Input name="designation" maxLength={80} placeholder={t("prfDesignationPh")} defaultValue={profile?.designation ?? ""} /></label>
          <label>{t("prfSubjects")}<Input name="subjects" maxLength={200} placeholder={t("prfSubjectsPh")} defaultValue={profile?.subjects ?? ""} /></label>
        </ActionForm>
      </Card>
    </>
  );
}
