import { Input } from "@/components/ui/input";
import { currentUser } from "@clerk/nextjs/server";
import { connectDb, Institution } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { resolveActiveMembership } from "@/server/auth";
import { getStaffProfile } from "@/server/staff";
import { saveProfileAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  const [school, profile, user] = await Promise.all([
    Institution.findOne({ _id: actor.institutionId }).lean() as unknown as Promise<{ name: string } | null>,
    getStaffProfile(actor.institutionId, actor.membershipId),
    currentUser(),
  ]);
  const role = t(`role_${actor.role}`);
  const school_ = school?.name ?? t("wlSchoolFallback");
  const suggestedName = profile?.fullName ?? ([user?.firstName, user?.lastName].filter(Boolean).join(" ") || "");

  return (
    <section className="mx-auto my-[8vh] grid max-w-[440px] gap-3.5 rounded-xl border border-border bg-surface p-[22px] shadow-card">
      <p className="m-0 mb-2 text-xs font-bold tracking-[0.12em] text-fg-muted">{t("wlTag")}</p>
      <h1 className="m-0 text-xl font-bold">{user?.firstName ? t("wlTitleName", { school: school_, name: user.firstName }) : t("wlTitle", { school: school_ })}</h1>
      <p className="m-0 text-sm text-fg-muted">{t("wlJoined", { role })}</p>
      <ActionForm action={saveProfileAction} submitLabel={t("wlSave")}>
        <label>{t("wlFullName")}<Input name="fullName" required minLength={2} maxLength={100} defaultValue={suggestedName} autoComplete="name" /></label>
        <label>{t("wlMobile")}<Input name="phone" required inputMode="tel" placeholder="01XXXXXXXXX" defaultValue={profile?.phone ?? ""} autoComplete="tel" /></label>
        <label>{t("wlDesig")}<Input name="designation" maxLength={80} placeholder={t("wlDesigPh")} defaultValue={profile?.designation ?? ""} /></label>
        <label>{t("wlSubjects")}<Input name="subjects" maxLength={200} placeholder={t("wlSubjectsPh")} defaultValue={profile?.subjects ?? ""} /></label>
      </ActionForm>
    </section>
  );
}
