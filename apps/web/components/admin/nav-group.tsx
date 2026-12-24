"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavLink } from "./nav-link";
import { AreaIcon } from "./area-icon";
import type { AreaId } from "@/lib/admin-nav";

type Props = { id: AreaId; label: string; items: Array<{ href: string; label: string }> };

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
const head = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm font-semibold text-side-text transition-colors duration-150 hover:bg-side-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand";

/**
 * One work area in the sidebar, two levels deep: the area is a row with an icon; its pages sit below it, indented
 * behind a guide line. A click folds or unfolds the pages. The area holding the current page opens by itself.
 * An area with a single page is just a link. Folded pages are removed from tab order (inert) and from the layout.
 */
export function NavGroupSection({ id, label, items }: Props) {
  const pathname = usePathname() ?? "";
  const holdsPage = items.some((i) => isActive(pathname, i.href));
  const [open, setOpen] = useState(holdsPage);
  // Landing on a page inside a folded area (a link elsewhere) opens it; the user can still fold it again.
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) { setSeen(pathname); if (holdsPage) setOpen(true); }
  const ring = "data-[tour-on=true]:ring-2 data-[tour-on=true]:ring-brand data-[tour-on=true]:ring-offset-2";

  const only = items[0];
  if (items.length === 1 && only) {
    return (
      <div data-tour={id} className={`rounded-lg ${ring}`}>
        <Link href={only.href} aria-current={holdsPage ? "page" : undefined} className={`${head} aria-[current=page]:bg-side-hover aria-[current=page]:shadow-[inset_3px_0_0_var(--brand)] rtl:aria-[current=page]:shadow-[inset_-3px_0_0_var(--brand)]`}>
          <AreaIcon id={id} />
          <span className="min-w-0 flex-1 truncate">{label}</span>
        </Link>
      </div>
    );
  }
  return (
    <div role="group" aria-label={label} data-tour={id} className={`rounded-lg ${ring}`}>
      <button type="button" aria-expanded={open} aria-controls={`nav-${id}`} onClick={() => setOpen((v) => !v)} className={`${head} ${holdsPage ? "text-white" : ""}`}>
        <AreaIcon id={id} />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span aria-hidden className={`text-base leading-none text-side-muted transition-transform duration-200 ${open ? "rotate-90" : "rtl:rotate-180"}`}>›</span>
      </button>
      {/* grid-rows 0fr -> 1fr animates the height; `inert` keeps folded links out of the tab order */}
      <div id={`nav-${id}`} inert={!open} className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="min-h-0 overflow-hidden">
          <div className="ms-6 mt-1 grid gap-0.5 border-s border-side-line ps-2 pb-1">
            {items.map((item) => <NavLink key={item.href} {...item} />)}
          </div>
        </div>
      </div>
    </div>
  );
}
