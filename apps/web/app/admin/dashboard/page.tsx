import { Suspense } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { locales } from "@schoolos/i18n";
import { makeT, type T } from "@/lib/t";
import { pickLocale } from "@/lib/locale-pick";
import { STAFF_PROFILE_ROLES, can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { DashboardView } from "@/components/admin/dashboard-view";
import { PageHeading } from "@/components/admin/page-heading";
import { Skeleton } from "@/components/ui/skeleton";
import { timedRead } from "@/server/perf";
import { priorityActions } from "@/lib/home";
import { getKpis } from "@/server/dashboard";
import { resolveActiveMembership, type Actor } from "@/server/auth";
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
  const actor = await timedRead("dashboard.membership", () => resolveActiveMembership());
  await timedRead("dashboard.connection", () => connectDb());
  // Start the dashboard reads now so they overlap the staff-profile check (one wait, not two).
  const data = Promise.all([
    timedRead("dashboard.setup", () => getSetupProgress(actor.institutionId)),
    timedRead("dashboard.kpis", () => getKpis(actor, t)),
  ]);
  data.catch(() => {}); // a redirect below must not leave an unhandled rejection; the body still sees the error
  // Invited staff finish their profile before using the dashboard.
  if (STAFF_PROFILE_ROLES.includes(actor.role) && !(await timedRead("dashboard.staffProfile", () => getStaffProfile(actor.institutionId, actor.membershipId)))) {
    redirect("/admin/welcome");
  }
  return (
    <>
      <PageHeading title={greeting(t)} description={t("dashSub")} />
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardBody actor={actor} t={t} data={data} />
      </Suspense>
    </>
  );
}

async function DashboardBody({ actor, t, data }: { actor: Actor; t: T; data: Promise<[Awaited<ReturnType<typeof getSetupProgress>>, Awaited<ReturnType<typeof getKpis>>]> }) {
  const [progress, kpis] = await data;
  const actions = priorityActions(kpis, (permission) => can(actor.role, permission), 4, t);
  return <DashboardView t={t} kpis={kpis} actions={actions} progress={progress} />;
}

function DashboardSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-4">
      <Skeleton className="h-24" />
      <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28" />)}
      </div>
    </div>
  );
}
