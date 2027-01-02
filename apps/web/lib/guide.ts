/**
 * Short how-to guides for the everyday jobs. Not a wizard: a person opens one when they need it. Each guide lists the steps
 * in plain words and links to the real screen; text lives in @schoolos/i18n as guide_<id>_title and guide_<id>_s1..sN.
 */
export type Guide = { id: string; permission: string; href: string; steps: number };

export const GUIDES: Guide[] = [
  { id: "attendance", permission: "attendance:submit", href: "/admin/academics/attendance", steps: 5 },
  { id: "payment", permission: "fees:write", href: "/admin/finance/fees/invoices", steps: 5 },
  { id: "marks", permission: "exams:enter", href: "/admin/exams", steps: 5 },
  { id: "paper", permission: "papers:write", href: "/admin/papers", steps: 5 },
  { id: "admission", permission: "admissions:write", href: "/admin/admissions", steps: 4 },
  { id: "notice", permission: "notices:send", href: "/admin/communications/notices", steps: 4 },
];

/** The guides this role may act on, in a fixed order. */
export const guidesFor = (allowed: (permission: string) => boolean): Guide[] => GUIDES.filter((g) => allowed(g.permission));
