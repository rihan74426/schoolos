"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { NavLink } from "./nav-link";

type Props = { id: string; label: string; items: Array<{ href: string; label: string }> };

/** One work area in the sidebar. Opens by default when it holds the current page or is Home; the rest stay folded so a long menu stays short. */
export function NavGroupSection({ id, label, items }: Props) {
  const pathname = usePathname() ?? "";
  const holdsPage = items.some((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  const [open, setOpen] = useState(holdsPage || id === "home");
  // Landing on a page inside a folded area (a link elsewhere) opens it; the user can still fold it again.
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) { setSeen(pathname); if (holdsPage) setOpen(true); }
  return (
    <div role="group" aria-label={label} data-tour={id} className="grid gap-1 rounded-lg data-[tour-on=true]:ring-2 data-[tour-on=true]:ring-brand data-[tour-on=true]:ring-offset-2">
      <button type="button" aria-expanded={open} aria-controls={`nav-${id}`} onClick={() => setOpen((v) => !v)} className="m-0 flex min-h-9 w-full items-center justify-between rounded-md px-3 pb-1 pt-3 text-start text-xs font-bold text-side-muted hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand">
        <span>{label}</span>
        <span aria-hidden className={`transition-transform duration-150 ${open ? "rotate-90" : "rtl:rotate-180"}`}>›</span>
      </button>
      <div id={`nav-${id}`} hidden={!open} className="grid gap-1">
        {items.map((item) => <NavLink key={item.href} {...item} />)}
      </div>
    </div>
  );
}
