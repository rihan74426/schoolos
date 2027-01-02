import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Institution } from "@schoolos/db";
import { can, previewableRoles, tourStops } from "@schoolos/core";
import { locales } from "@schoolos/i18n";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { MobileNav } from "./mobile-nav";
import { SchoolLogo } from "@/components/school-logo";
import { BrandMark } from "@/components/brand-mark";
import { PwaRegister } from "@/components/pwa-register";
import { OfflineSync } from "./offline-sync";
import { NoticeBell } from "./notice-bell";
import { AccountMenu } from "./account-menu";
import { accountMenuFor, initialsOf } from "@/lib/account-menu";
import { getStaffProfile } from "@/server/staff";
import { NavGroupSection } from "./nav-group";
import { buildNav } from "@/lib/admin-nav";
import { quickActions } from "@/lib/home";
import { getActiveMemberships } from "@/server/auth";
import { timedRead } from "@/server/perf";
import { getSetupProgress } from "@/server/setup";
import { getTourState } from "@/server/tour";
import { Tour, TourHelp, type TourLabels } from "./tour";
import { tourText } from "@/lib/tour-text";
import { makeT } from "@/lib/t";
import { pickLocale } from "@/lib/locale-pick";
import { LanguageSwitch } from "@/components/language-switch";
import { setActiveSchoolAction, setThemeAction } from "@/app/admin/actions";

export async function AdminShell({ children }: { children: ReactNode }) {
  const { userId } = await timedRead("shell.auth", () => auth());
  const memberships = userId ? await timedRead("shell.memberships", () => getActiveMemberships(userId)) : [];
  const cookieStore = await cookies();
  const activeSchoolId = cookieStore.get("active-school")?.value;
  const locale = pickLocale((name) => cookieStore.get(name)?.value);
  const messages = locales[locale];
  const t = makeT(messages as Record<string, string>);
  const themeCookie = cookieStore.get("schoolos-theme")?.value;
  const theme = themeCookie === "light" || themeCookie === "dark" ? themeCookie : "system";
  const nextTheme = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
  const activeMembership =
    memberships.find(
      (membership) => String(membership.institutionId) === activeSchoolId,
    ) ?? (memberships.length === 1 ? memberships[0] : undefined);
  const role = activeMembership?.role;
  // Guardians never use the staff workspace; their pages live under /guardian.
  if (role && can(role, "guardian:read")) redirect("/guardian");
  const groups = buildNav((permission) => role !== undefined && can(role, permission), (key) => messages[key as keyof typeof locales.en]);
  // Start the school-name lookup now so it overlaps with the tour read below.
  const institutionsPending: Promise<Array<{ _id: unknown; name: string }>> =
    memberships.length > 0
      ? (Institution.find({ _id: { $in: memberships.map(({ institutionId }) => institutionId) } }).select("name").lean().exec() as unknown as Promise<Array<{ _id: unknown; name: string }>>)
      : Promise.resolve([]);
  // The signed-in person's name for the account menu; read alongside the school name so it adds no wait.
  const profilePending = activeMembership ? getStaffProfile(activeMembership.institutionId, activeMembership._id).catch(() => null) : Promise.resolve(null);
  // Tour: only for staff with a school. Stops come from the same area list the menu uses, so they match what this role can open.
  let tour: { stops: Array<{ id: string; title: string; body: string }>; state: Awaited<ReturnType<typeof getTourState>>; nextAction: { label: string; href: string } } | null = null;
  if (activeMembership && role) {
    const allowed = (permission: string) => can(role, permission);
    const m = messages as Record<string, string>;
    const stops = tourStops(role, groups.map((g) => g.id)).map((s) => tourText(m, role, s as { id: string; title: string; body: string; note?: string }));
    const actor = { institutionId: activeMembership.institutionId, membershipId: activeMembership._id } as Parameters<typeof getTourState>[0];
    // Setup progress (8 counts) only feeds the "what next" button shown when the tour ends, so read it only while a tour is running.
    const state = await timedRead("shell.tour", () => getTourState(actor));
    const setup = state?.status === "IN_PROGRESS" && allowed("structure:write") ? await timedRead("shell.tourSetup", () => getSetupProgress(activeMembership.institutionId)) : null;
    const first = quickActions(allowed, 1, t)[0];
    tour = { stops, state, nextAction: setup?.next ? { label: t(`setup_${setup.next.key}_title`), href: setup.next.href } : first ? { label: first.label, href: first.href } : { label: t("goHome"), href: "/admin/dashboard" } };
  }
  const [institutions, staffProfile] = await Promise.all([institutionsPending, profilePending]);
  const institutionName = institutions.find(
    (candidate) =>
      String(candidate._id) === String(activeMembership?.institutionId),
  )?.name;

  const previewRoles = role ? previewableRoles(role) : [];
  const roleLabel = activeMembership ? t(`role_${activeMembership.role}`) : "";
  const themeName = (v: string) => t(v === "dark" ? "themeDark" : v === "light" ? "themeLight" : "themeSystem");
  const linkClass = "text-sm font-semibold text-brand";
  const menu = activeMembership && role
    ? accountMenuFor((permission) => can(role, permission), previewRoles, t, (r) => t(`role_${r}`))
    : null;
  const displayName = staffProfile?.fullName?.trim() || roleLabel;

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-[220px] flex-none flex-col bg-side px-3 pb-4 pt-5 text-side-text md:flex lg:w-[248px] lg:px-3.5 print:hidden">
        <Link href="/admin/dashboard" className="flex items-center gap-3 px-2 pb-6 text-[17px] font-bold ">
          <SchoolLogo
            institutionId={activeMembership?.institutionId}
            className="size-9 flex-none rounded-[10px] bg-white object-contain p-0.5"
            fallback={<BrandMark className="h-9 w-auto flex-none rounded-[10px] bg-white p-1" />}
          />
          <span>
            {t("appName")}
            <small className="mt-0.5 block text-xs font-normal text-side-muted">{t("adminWorkspace")}</small>
          </span>
        </Link>
        <nav aria-label={t("mainNav")} className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {groups.map((g) => <NavGroupSection key={g.id} id={g.id} label={g.label} items={g.items} />)}
        </nav>
        <div className="mt-auto flex items-center gap-2.5 border-t border-side-line px-2 pt-3.5 text-xs">
          <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-full bg-side-hover font-semibold">
            {(institutionName ?? "S").slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate">{institutionName ?? "SchoolOS"}</span>
            <small className="block text-xs text-side-muted">{roleLabel}</small>
          </span>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex min-h-14 flex-wrap items-center justify-end gap-x-4 gap-y-2 border-b border-line bg-surface/85 px-4 py-2 text-xs text-fg-muted backdrop-blur md:px-8 print:hidden">
          <span className="me-auto flex items-center gap-2 font-bold text-fg md:hidden">
            <SchoolLogo institutionId={activeMembership?.institutionId} className="size-7 rounded-md object-contain" />
            {institutionName ?? "SchoolOS"}
          </span>
          <span className="hidden max-w-[40ch] truncate sm:inline">{institutionName ?? messages.institutionWorkspace}</span>
          {memberships.length > 1 && activeMembership ? (
            <form action={setActiveSchoolAction} className="flex items-center gap-1.5">
              <label className="sr-only" htmlFor="active-school-picker">{messages.switchInstitution}</label>
              <Select id="active-school-picker" name="institutionId" defaultValue={String(activeMembership.institutionId)} className="min-h-9 w-auto max-w-44 py-1 text-sm">
                {memberships.map((membership) => (
                  <option key={String(membership.institutionId)} value={String(membership.institutionId)}>
                    {institutions.find((item) => String(item._id) === String(membership.institutionId))?.name ?? String(membership.institutionId)}
                  </option>
                ))}
              </Select>
              <Button type="submit" variant="secondary" size="sm">{messages.switchInstitution}</Button>
            </form>
          ) : memberships.length > 1 ? (
            <Link href="/admin/select-school" className={linkClass}>{messages.chooseInstitution}</Link>
          ) : null}
          {memberships.length === 0 ? <Link href="/onboarding" className={linkClass}>{messages.finishSetup}</Link> : null}
          {groups.some((g) => g.id === "institution") ? <Link href="/admin/settings" className={`${linkClass} md:hidden`}>{messages.areaInstitution}</Link> : null}
          {tour ? <TourHelp className={linkClass} label={messages.tourHelp} /> : null}
          {role ? <Link href="/admin/guide" className={linkClass}>{messages.guideLink}</Link> : null}
          {activeMembership && role && can(role, "tasks:work") ? <Suspense fallback={null}><NoticeBell actor={{ institutionId: activeMembership.institutionId, membershipId: activeMembership._id } as never} /></Suspense> : null}
          <LanguageSwitch current={locale} label={messages.language} />
          <PwaRegister label={messages.pwaInstall} />
          <form action={setThemeAction}>
            <input type="hidden" name="theme" value={nextTheme} />
            <Button type="submit" variant="ghost" size="icon" aria-label={t("themeSwitch", { now: themeName(theme), next: themeName(nextTheme) })} title={themeName(theme)}>
              {theme === "dark" ? "☾" : theme === "light" ? "☀" : "◐"}
            </Button>
          </form>
          {menu ? (
            <AccountMenu
              name={displayName} initials={initialsOf(displayName)} roleLabel={roleLabel} school={institutionName ?? ""}
              shortcuts={menu.shortcuts} links={menu.links} viewAs={menu.viewAs}
              labels={{ menu: t("acctMenu"), shortcuts: t("acctShortcuts"), viewAs: t("acctViewAs"), signOut: t("acctSignOut"), signingOut: t("acctSigningOut") }}
            />
          ) : <span className="font-semibold text-fg">{messages.setupRequired}</span>}
        </header>
        <main className="p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] motion-safe:animate-page-in sm:p-6 md:pb-8 lg:p-8">{activeMembership && role && can(role, "attendance:submit") ? <OfflineSync actorKey={String(activeMembership._id)} labels={{ one: t("osOne"), many: t("osMany"), rejected: t("osRejected"), dismiss: t("osDismiss"), refused: t("osRefused") }} /> : null}{children}</main>
      </div>
      <MobileNav groups={groups} label={t("quickNav")} />
      {tour ? <Tour labels={tourLabels(messages as Record<string, string>)} stops={tour.stops} status={tour.state?.status ?? "NONE"} step={tour.state?.step ?? 0} nextAction={tour.nextAction} /> : null}
    </div>
  );
}

const tourLabels = (m: Record<string, string>): TourLabels => ({
  welcomeTitle: m.tourWelcomeTitle, welcomeBody: m.tourWelcomeBody, start: m.tourStart, later: m.tourLater, own: m.tourOwn,
  back: m.tourBack, next: m.tourNext, finish: m.tourFinish, skip: m.tourSkip, pause: m.tourPause, close: m.tourClose,
  stepOf: m.tourStepOf, progress: m.tourProgress, doneTitle: m.tourDoneTitle, doneNext: m.tourDoneNext, help: m.tourHelp,
});
