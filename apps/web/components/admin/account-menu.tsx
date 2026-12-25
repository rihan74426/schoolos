"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useClerk } from "@clerk/nextjs";

export type MenuLink = { href: string; label: string };
export type AccountMenuProps = {
  name: string; initials: string; roleLabel: string; school: string;
  shortcuts: MenuLink[]; links: MenuLink[]; viewAs: MenuLink[];
  labels: { menu: string; shortcuts: string; viewAs: string; signOut: string; signingOut: string };
};

const itemClass = "flex min-h-tap items-center rounded-md px-3 text-sm hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none";

/**
 * The person's own menu: who they are, shortcuts for what their role may do, profile and settings, and sign out.
 * The lists are built on the server from the permission matrix, so a lower role never receives a link it may not use.
 */
export function AccountMenu({ name, initials, roleLabel, school, shortcuts, links, viewAs, labels }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { signOut } = useClerk();

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);

  const close = () => setOpen(false);
  const group = (title: string | null, items: MenuLink[]) => items.length ? (
    <div role="group" aria-label={title ?? undefined} className="grid gap-0.5 border-t border-line px-1.5 py-1.5">
      {title ? <p className="m-0 px-3 pb-0.5 pt-1 text-[11px] font-semibold uppercase tracking-wide text-fg-muted">{title}</p> : null}
      {items.map((l) => <Link key={l.href + l.label} href={l.href} role="menuitem" className={itemClass} onClick={close}>{l.label}</Link>)}
    </div>
  ) : null;

  return (
    <div ref={root} className="relative">
      <button
        ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}
        className="flex min-h-tap items-center gap-2 rounded-full border border-line bg-surface py-1 pe-3 ps-1 text-start hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
      >
        <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-full bg-brand text-xs font-bold text-white">{initials}</span>
        <span className="hidden min-w-0 sm:block">
          <span className="block max-w-[16ch] truncate text-xs font-semibold text-fg">{name}</span>
          <span className="block max-w-[16ch] truncate text-[11px] text-fg-muted">{roleLabel}</span>
        </span>
        <span aria-hidden="true" className="text-[10px] text-fg-muted">▾</span>
        <span className="sr-only">{labels.menu}: {name}, {roleLabel}</span>
      </button>
      {open ? (
        <div id={id} role="menu" aria-label={labels.menu} className="absolute end-0 top-full z-30 mt-2 max-h-[80dvh] w-72 overflow-y-auto rounded-xl border border-line bg-surface text-fg shadow-card">
          <div className="flex items-center gap-3 px-4 py-3">
            <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-full bg-brand text-sm font-bold text-white">{initials}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{name}</span>
              <span className="block truncate text-xs text-fg-muted">{roleLabel}</span>
              <span className="block truncate text-xs text-fg-muted">{school}</span>
            </span>
          </div>
          {group(labels.shortcuts, shortcuts)}
          {group(null, links)}
          {group(labels.viewAs, viewAs)}
          <div className="border-t border-line px-1.5 py-1.5">
            <button
              type="button" role="menuitem" disabled={leaving} className={`${itemClass} w-full text-start font-semibold text-err disabled:opacity-60`}
              onClick={async () => { setLeaving(true); try { await signOut({ redirectUrl: "/" }); } finally { setLeaving(false); } }}
            >
              {leaving ? labels.signingOut : labels.signOut}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
