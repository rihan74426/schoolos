import { Input } from "@/components/ui/input";
import { currentUser } from "@clerk/nextjs/server";
import { connectDb, Institution } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { resolveActiveMembership } from "@/server/auth";
import { getStaffProfile } from "@/server/staff";
import { saveProfileAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  const actor = await resolveActiveMembership();
  await connectDb();
  const [school, profile, user] = await Promise.all([
    Institution.findOne({ _id: actor.institutionId }).lean() as unknown as Promise<{ name: string } | null>,
    getStaffProfile(actor.institutionId, actor.membershipId),
    currentUser(),
  ]);
  const role = actor.role.replace(/_/g, " ").toLowerCase();
  const suggestedName = profile?.fullName ?? ([user?.firstName, user?.lastName].filter(Boolean).join(" ") || "");

  return (
    <section className="mx-auto my-[8vh] grid max-w-[440px] gap-3.5 rounded-xl border border-border bg-surface p-[22px] shadow-card">
      <p className="m-0 mb-2 text-xs font-bold tracking-[0.12em] text-fg-muted">WELCOME</p>
      <h1 className="m-0 text-xl font-bold">Welcome to {school?.name ?? "your school"}{user?.firstName ? `, ${user.firstName}` : ""}</h1>
      <p className="m-0 text-sm text-fg-muted">You joined as <strong>{role}</strong>. Tell us a little about yourself so colleagues and guardians know who you are.</p>
      <ActionForm action={saveProfileAction} submitLabel="Save and continue">
        <label>Full name<Input name="fullName" required minLength={2} maxLength={100} defaultValue={suggestedName} autoComplete="name" /></label>
        <label>Mobile number<Input name="phone" required inputMode="tel" placeholder="01XXXXXXXXX" defaultValue={profile?.phone ?? ""} autoComplete="tel" /></label>
        <label>Designation (optional)<Input name="designation" maxLength={80} placeholder="Assistant teacher" defaultValue={profile?.designation ?? ""} /></label>
        <label>Subjects you teach (optional)<Input name="subjects" maxLength={200} placeholder="Quran, Arabic, Math" defaultValue={profile?.subjects ?? ""} /></label>
      </ActionForm>
    </section>
  );
}
