import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { locales } from "@schoolos/i18n";
import { makeT, type T } from "@/lib/t";
import { pickLocale } from "@/lib/locale-pick";
import { STAFF_PROFILE_ROLES, can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { DashboardView } from "@/components/admin/dashboard-view";
import { PageHeading } from "@/components/admin/page-heading";
import { quickActions } from "@/lib/home";
import { getKpis } from "@/server/dashboard";
import { resolveActiveMembership } from "@/server/auth";
import { getSetupProgress } from "@/server/setup";
import { getStaffProfile } from "@/server/staff";

export const dynamic = "force-dynamic";

function greeting(t: T) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Dhaka" }).format(new Date())) % 24;
  return t(hour < 12 ? "greetMorning" : hour < 17 ? "greetAfternoon" : "greetEvening");
}

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const t = makeT(locales[pickLocale((name) => cookieStore.get(name)?.value)] as Record<string, string>);
  const actor = await resolveActiveMembership();
  await connectDb();
  // Invited staff finish their profile before using the dashboard.
  if (STAFF_PROFILE_ROLES.includes(actor.role) && !(await getStaffProfile(actor.institutionId, actor.membershipId))) {
    redirect("/admin/welcome");
  }
  const [progress, kpis] = await Promise.all([getSetupProgress(actor.institutionId), getKpis(actor, t)]);
  const actions = quickActions((permission) => can(actor.role, permission), 4, t);

  return (
    <>
      <PageHeading title={greeting(t)} description={t("dashSub")} />
      <DashboardView t={t} kpis={kpis} actions={actions} progress={progress} />
    </>
  );
}
