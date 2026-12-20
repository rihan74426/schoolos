import Link from "next/link";
import type { Metadata } from "next";
import { ACCESS_AREAS, ROLES, ROLE_INFO, accessGrid, roleAccess } from "@schoolos/core";
import { BrandLockup } from "@/components/brand-mark";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Who can do what",
  description: "Every role in SchoolOS, what it can do and where its limits are. Built from the rules the app itself enforces.",
};

const card = "grid content-start gap-2 rounded-card border border-line bg-surface p-4 shadow-card";
const STAFF = ROLES.filter((r) => r !== "STUDENT");
type Access = { summary: string; limits: string[]; invites: string[]; areas: Array<{ id: string; title: string; can: string[]; cannot: string[] }> };
const info = ROLE_INFO as Record<string, { title: string }>;
const short: Record<string, string> = { OWNER: "Owner", ADMIN: "Admin", PRINCIPAL: "Principal", VICE_PRINCIPAL: "Vice princ.", ACADEMIC_COORDINATOR: "Coord.", TEACHER: "Teacher", ACCOUNTS: "Accounts", GUARDIAN: "Guardian" };

export default function RolesPage() {
  const grid = accessGrid(STAFF);
  const total = ACCESS_AREAS.reduce((n, a) => n + a.actions.length, 0);
  return (
    <main className="min-h-dvh bg-bg text-fg">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-4">
        <BrandLockup />
        <Link href="/" className={buttonVariants({ variant: "secondary", size: "sm" })}>Home</Link>
      </header>
      <section className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-8 sm:py-12">
        <h1 className="m-0 text-3xl font-bold tracking-tight sm:text-4xl">Who can do what</h1>
        <p className="m-0 max-w-2xl leading-relaxed text-fg-muted">SchoolOS works like a real school office: every person has a post, and each post has clear powers and clear limits. {total} actions across {ACCESS_AREAS.length} areas are checked on the server for every request, so a hidden button is never the only lock. This page is generated from those same rules.</p>
        <ul className="m-0 grid list-none gap-2 p-0 text-sm sm:grid-cols-3">
          <li className={card}><b>One school, one wall</b>Staff and guardians see only their own school. No role crosses to another school.</li>
          <li className={card}><b>Assigned work only</b>Teachers act only on the sections and subjects they are assigned to.</li>
          <li className={card}><b>Nothing changes silently</b>Attendance, fees, marks and results change only by a recorded, reasoned correction.</li>
        </ul>
      </section>

      <section className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-6" aria-labelledby="posts-h">
        <h2 id="posts-h" className="m-0 text-2xl font-bold tracking-tight">The posts</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {STAFF.map((r) => {
            const a = roleAccess(r) as Access;
            const n = a.areas.reduce((s, x) => s + x.can.length, 0);
            return (
              <details key={r} className={card}>
                <summary className="cursor-pointer list-none">
                  <span className="block text-lg font-semibold">{info[r].title}</span>
                  <span className="block text-sm text-fg-muted">{a.summary}</span>
                  <span className="mt-1 block text-xs text-fg-muted">{n} of {total} actions · tap to see</span>
                </summary>
                <div className="mt-2 grid gap-3 text-sm">
                  {a.areas.filter((x) => x.can.length).map((x) => (
                    <div key={x.id}><b>{x.title}</b><ul className="m-0 ps-5">{x.can.map((c) => <li key={c}>{c}</li>)}</ul></div>
                  ))}
                  <div><b>Limits</b><ul className="m-0 ps-5">{a.limits.map((l) => <li key={l}>{l}</li>)}</ul></div>
                  {a.invites.length ? <p className="m-0 text-xs text-fg-muted">Can invite: {a.invites.map((i) => info[i].title).join(", ")}.</p> : null}
                </div>
              </details>
            );
          })}
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-6 pb-16" aria-labelledby="grid-h">
        <h2 id="grid-h" className="m-0 text-2xl font-bold tracking-tight">Everything at a glance</h2>
        {grid.map((g) => (
          <div key={g.id} className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <caption className="p-3 text-start text-base font-semibold">{g.title}</caption>
              <thead><tr><th scope="col" className="p-2 text-start font-medium text-fg-muted">Action</th>{STAFF.map((r) => <th key={r} scope="col" className="p-2 text-center text-xs font-medium text-fg-muted">{short[r]}</th>)}</tr></thead>
              <tbody>
                {g.rows.map((row) => (
                  <tr key={row.label} className="border-t border-line">
                    <th scope="row" className="p-2 text-start font-normal">{row.label}</th>
                    {row.allowed.map((ok, i) => <td key={STAFF[i]} className="p-2 text-center"><span aria-hidden="true">{ok ? "✓" : "–"}</span><span className="sr-only">{ok ? "Yes" : "No"}</span></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        <p className="m-0 text-xs text-fg-muted">Teachers are further limited to their assigned sections and subjects. Vice principals see only the plans pushed to them.</p>
      </section>
    </main>
  );
}
