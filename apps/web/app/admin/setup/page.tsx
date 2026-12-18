import Link from "next/link";
import { cookies } from "next/headers";
import { locales } from "@schoolos/i18n";
import { makeT } from "@/lib/t";
import { pickLocale } from "@/lib/locale-pick";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { resolveActiveMembership } from "@/server/auth";
import { getSetupProgress } from "@/server/setup";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const store = await cookies();
  const t = makeT(locales[pickLocale((n) => store.get(n)?.value)] as Record<string, string>);
  const actor = await resolveActiveMembership();
  if (!can(actor.role, "structure:read")) {
    return <Card><p className="m-0 text-sm text-fg-muted">{t("setupNoAccess")}</p></Card>;
  }
  await connectDb();
  const p = await getSetupProgress(actor.institutionId);
  const phases = [1, 2, 3, 4, 5, 6].map((n) => ({ n, steps: p.steps.filter((s) => s.phase === n) }));
  return (
    <>
      <PageHeading title={t("setupTitle")} description={t("setupIntro")} />
      <p className="m-0 mb-4 text-sm text-fg-muted" role="status">
        {p.next ? <>{t("setupRequiredDone", { done: p.requiredDone, total: p.requiredTotal })} {t("setupNextLabel")} <Link href={p.next.href} className="font-semibold text-brand">{t(`setup_${p.next.key}_title`)}</Link>.</> : t("setupAllDone")}
      </p>
      <ol className="m-0 grid list-none gap-3 p-0">
        {phases.map(({ n, steps }) => (
          <li key={n}>
            <Card>
              <h2 className="m-0 mb-2 text-base font-semibold"><span className="text-fg-muted">{n}.</span> {t(`setupPhase_${n}`)}</h2>
              <ul className="m-0 grid list-none gap-2 p-0">
                {steps.map((s) => (
                  <li key={s.key}>
                    <Link href={s.href} className="flex min-h-14 items-center gap-3 rounded-card border border-line bg-surface p-3 transition duration-200 ease-brand hover:border-brand">
                      <span aria-hidden="true" className={s.done ? "grid size-8 flex-none place-items-center rounded-full bg-ok text-sm font-bold text-white" : "grid size-8 flex-none place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand"}>{s.done ? "✓" : "•"}</span>
                      <span className="grid min-w-0 gap-0.5">
                        <strong className="text-sm text-fg">{t(`setup_${s.key}_title`)} <Badge tone={s.required ? "brand" : "muted"}>{s.done ? t("setupDone") : s.required ? t("setupRequired") : t("setupOptional")}</Badge></strong>
                        <small className="text-xs leading-normal text-fg-muted">{t(`setup_${s.key}_desc`)} {t(`setup_${s.key}_why`)}</small>
                        {!s.done && s.blockedBy.length ? <small className="text-xs font-semibold text-warn">{t("setupDoFirst", { steps: s.blockedBy.map((k: string) => t(`setup_${k}_title`)).join(", ") })}</small> : null}
                      </span>
                      <span aria-hidden="true" className="ms-auto text-fg-muted rtl:-scale-x-100">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </li>
        ))}
      </ol>
    </>
  );
}
