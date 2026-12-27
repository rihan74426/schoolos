import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export default async function AdminNotFound() {
  const t = makeT(await getMessages());
  return (
    <section className="mx-auto grid max-w-md gap-3 rounded-card border border-line bg-surface p-6 text-center shadow-card">
      <h1 className="m-0 text-lg font-semibold">{t("nfTitle")}</h1>
      <p className="m-0 text-sm text-fg-muted">{t("nfBody")}</p>
      <div><Link href="/admin/dashboard" className={buttonVariants()}>{t("nfBack")}</Link></div>
    </section>
  );
}
