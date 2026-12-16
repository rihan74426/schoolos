"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { NavGroup } from "@/lib/admin-nav";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { AreaIcon } from "./area-icon";

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/**
 * Phone navigation: one tab per work area, same groups as the desktop sidebar.
 * An area with one destination links straight to it; otherwise the tab opens a sheet listing its pages.
 * Institution is reached from the header on phones, so the bar never has more than five tabs.
 */
export function MobileNav({ groups, label }: { groups: NavGroup[]; label: string }) {
  const pathname = usePathname() ?? "";
  const tab = "grid min-h-14 min-w-0 justify-items-center gap-0.5 border-0 bg-transparent px-0.5 py-2 text-xs text-fg-muted";
  const tabs = groups.filter((g) => g.id !== "institution");

  return (
    <nav aria-label={label} className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden print:hidden">
      {tabs.map((g) => {
        const active = g.items.some((i) => isActive(pathname, i.href));
        const cls = cn(tab, "data-[tour-on=true]:rounded-lg data-[tour-on=true]:ring-2 data-[tour-on=true]:ring-inset data-[tour-on=true]:ring-brand", active && "font-semibold text-brand");
        const inner = (<><AreaIcon id={g.id} /><span className="max-w-full truncate">{g.label}</span></>);
        const only = g.items[0];
        if (g.items.length === 1 && only) {
          return <Link key={g.id} data-tour={g.id} href={only.href} className={cls} aria-current={active ? "page" : undefined}>{inner}</Link>;
        }
        return (
          <Sheet key={g.id}>
            <SheetTrigger data-tour={g.id} className={cls}>{inner}</SheetTrigger>
            <SheetContent aria-describedby={undefined}>
              <SheetTitle className="mb-3 text-base font-semibold text-fg">{g.label}</SheetTitle>
              <ul className="m-0 grid list-none gap-2 p-0">
                {g.items.map((item) => (
                  <li key={item.href}>
                    <SheetClose asChild>
                      <Link
                        href={item.href}
                        aria-current={isActive(pathname, item.href) ? "page" : undefined}
                        className={cn("flex min-h-12 items-center rounded-card border border-line bg-surface-2 px-3 text-sm text-fg", isActive(pathname, item.href) && "border-brand bg-brand-soft font-semibold text-brand")}
                      >
                        {item.label}
                      </Link>
                    </SheetClose>
                  </li>
                ))}
              </ul>
            </SheetContent>
          </Sheet>
        );
      })}
    </nav>
  );
}
