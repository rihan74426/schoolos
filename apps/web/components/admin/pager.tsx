import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

/** Previous/Next links. `href(page)` builds the URL so filters survive paging. */
export async function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  const t = makeT(await getMessages());
  return (
    <nav className="mt-4 flex items-center justify-between gap-3" aria-label={t("pgNav")}>
      {page > 1 ? <Link className={cn(buttonVariants({ variant: "secondary" }))} href={href(page - 1)}>{t("pgPrev")}</Link> : <span />}
      <span className="text-sm text-fg-muted">{t("pgPage", { page, pages })}</span>
      {page < pages ? <Link className={cn(buttonVariants({ variant: "secondary" }))} href={href(page + 1)}>{t("pgNext")}</Link> : <span />}
    </nav>
  );
}
