"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Props = { href: string; label: string };

/** Sidebar link. Plain text label; the active page is marked with aria-current and a brand edge. */
export function NavLink({ href, label }: Props) {
  const pathname = usePathname() ?? "";
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className="flex min-h-11 items-center rounded-lg px-3 py-2 text-sm text-side-muted transition-colors duration-150 hover:bg-side-hover hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand aria-[current=page]:bg-side-hover aria-[current=page]:font-semibold aria-[current=page]:text-white aria-[current=page]:shadow-[inset_3px_0_0_var(--brand)] rtl:aria-[current=page]:shadow-[inset_-3px_0_0_var(--brand)]"
    >
      {label}
    </Link>
  );
}
