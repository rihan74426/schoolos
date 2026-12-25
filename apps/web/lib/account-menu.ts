import { mayUse, SETUP_NEED, type Need } from "@/lib/admin-nav";
import { quickActions } from "@/lib/home";
import type { T } from "@/lib/t";

export type MenuLink = { href: string; label: string };

/** Links to the person's own pages. Each one carries the permission it needs, the same way the sidebar does. */
const ACCOUNT_LINKS: Array<{ key: string; href: string; need: Need }> = [
  { key: "acctProfile", href: "/admin/profile", need: null },
  { key: "inboxTitle", href: "/admin/inbox", need: "tasks:work" },
  { key: "institutionSetup", href: "/admin/settings", need: SETUP_NEED },
];

/** What the account menu offers one role: shortcuts for what it may do, its own pages, and the lower roles it may preview. */
export function accountMenuFor(allowed: (permission: string) => boolean, previewRoles: string[], t: T, roleName: (role: string) => string) {
  return {
    shortcuts: quickActions(allowed, 12, t) as MenuLink[],
    links: ACCOUNT_LINKS.filter((l) => mayUse(l.need, allowed)).map((l) => ({ href: l.href, label: t(l.key) })),
    viewAs: previewRoles.map((r) => ({ href: `/admin/preview?role=${encodeURIComponent(r)}`, label: roleName(r) })),
  };
}

/** Initials for the avatar: first letter of the first two words, whatever the script. Empty name gives "?". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const out = words.map((w) => [...w][0]).join("");
  return out ? out.toUpperCase() : "?";
}
