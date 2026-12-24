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
      className="flex min-h-10 items-center rounded-md px-3 py-1.5 text-[13px] text-side-muted transition-colors duration-150 hover:bg-side-hover hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand aria-[current=page]:bg-side-hover aria-[current=page]:font-semibold aria-[current=page]:text-white aria-[current=page]:shadow-[inset_2px_0_0_var(--brand)] rtl:aria-[current=page]:shadow-[inset_-2px_0_0_var(--brand)]"
    >
      {label}
    </Link>
  );
}
