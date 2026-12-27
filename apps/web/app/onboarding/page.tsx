import { BrandMark } from "@/components/brand-mark";
import { buttonVariants } from "@/components/ui/button";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { connectDb, Institution, Membership } from "@schoolos/db";
import { isBootstrapAllowed } from "@/server/bootstrap";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { OnboardingForm } from "./onboarding-form";

export default async function OnboardingPage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  const t = makeT(await getMessages());

  await connectDb();
  const memberships = await Membership.find({
    clerkUserId: userId,
    active: true,
  }).lean();
  if (memberships.length > 0) redirect("/admin/dashboard");
  const isBootstrapAvailable = !(await Institution.exists({})) && (await isBootstrapAllowed());

  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-4">
      <section className="w-full max-w-lg rounded-[20px] border border-line bg-surface p-6 shadow-card sm:p-8">
        <p className="m-0 mb-2 text-xs font-bold uppercase tracking-[0.12em] text-fg-muted">{t("obTag")}</p>
        <BrandMark className="mb-3 h-10 w-auto" />
        <h1 className="m-0 mb-3 text-2xl font-bold text-fg">
          {isBootstrapAvailable ? t("obSetUp") : t("obNeedInvite")}
        </h1>
        {isBootstrapAvailable ? (
          <>
            <p className="m-0 text-sm leading-relaxed text-fg-muted">
              {t("obCreateFirst")}
            </p>
            <OnboardingForm labels={{ name: t("obName"), locale: t("obLocale"), preset: t("obPreset"), school: t("obPresetSchool"), madrasa: t("obPresetMadrasa"), hint: t("obHint"), creating: t("obCreating"), create: t("obCreate"), en: t("sylLangEn"), bn: t("sylLangBn"), ar: t("sylLangAr") }} />
          </>
        ) : (
          <>
            <p className="m-0 text-sm leading-relaxed text-fg-muted">
              {t("obClaimed")}
            </p>
            <Link className={buttonVariants({ className: "mt-5" })} href="/">
              {t("obHome")}
            </Link>
          </>
        )}
      </section>
    </main>
  );
}
