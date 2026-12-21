import Link from "next/link";
import { cookies } from "next/headers";
import type { Metadata } from "next";
import { ACCESS_AREAS, ACTION_BN, AREA_BN, ROLES, ROLE_BN, ROLE_INFO, accessGrid, roleAccess } from "@schoolos/core";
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
const TXT = {
  en: { home: "Home", h1: "Who can do what", posts: "The posts", glance: "Everything at a glance", action: "Action", limits: "Limits", invite: "Can invite", tap: "tap to see", of: "of", actions: "actions", yes: "Yes", no: "No", other: "বাংলা",
    intro: (n: number, a: number) => `SchoolOS works like a real school office: every person has a post, and each post has clear powers and clear limits. ${n} actions across ${a} areas are checked on the server for every request, so a hidden button is never the only lock. This page is generated from those same rules.`,
    c1: ["One school, one wall", "Staff and guardians see only their own school. No role crosses to another school."], c2: ["Assigned work only", "Teachers act only on the sections and subjects they are assigned to."], c3: ["Nothing changes silently", "Attendance, fees, marks and results change only by a recorded, reasoned correction."],
    foot: "Teachers are further limited to their assigned sections and subjects. Vice principals see only the plans pushed to them." },
  bn: { home: "হোম", h1: "কে কী করতে পারে", posts: "পদসমূহ", glance: "এক নজরে সব", action: "কাজ", limits: "সীমা", invite: "আমন্ত্রণ করতে পারেন", tap: "দেখতে ট্যাপ করুন", of: "টির মধ্যে", actions: "কাজ", yes: "হ্যাঁ", no: "না", other: "English",
    intro: (n: number, a: number) => `SchoolOS চলে বাস্তব স্কুল অফিসের মতো: প্রত্যেকের একটি পদ, প্রতিটি পদের স্পষ্ট ক্ষমতা ও স্পষ্ট সীমা। ${a}টি এলাকায় ${n}টি কাজ প্রতিটি অনুরোধে সার্ভারে যাচাই হয়, তাই লুকানো বোতামই একমাত্র তালা নয়। এই পাতা সেই একই নিয়ম থেকে তৈরি।`,
    c1: ["এক স্কুল, এক দেয়াল", "কর্মী ও অভিভাবক শুধু নিজের স্কুল দেখেন। কোনো পদ অন্য স্কুলে যেতে পারে না।"], c2: ["শুধু নিয়োগ পাওয়া কাজ", "শিক্ষক শুধু নিজের নিয়োগ পাওয়া শাখা ও বিষয়ে কাজ করেন।"], c3: ["কিছুই নিঃশব্দে বদলায় না", "উপস্থিতি, ফি, নম্বর ও ফলাফল বদলায় শুধু লিখিত, কারণসহ সংশোধনে।"],
    foot: "শিক্ষকেরা আরও সীমিত: শুধু নিজের শাখা ও বিষয়। সহকারী অধ্যক্ষ শুধু তাঁকে পাঠানো পরিকল্পনা দেখেন।" },
} as const;
const short: Record<string, string> = { OWNER: "Owner", ADMIN: "Admin", PRINCIPAL: "Principal", VICE_PRINCIPAL: "Vice princ.", ACADEMIC_COORDINATOR: "Coord.", TEACHER: "Teacher", ACCOUNTS: "Accounts", GUARDIAN: "Guardian" };

export default async function RolesPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { lang } = await searchParams;
  const saved = (await cookies()).get("schoolos-locale")?.value;
  const l: "en" | "bn" = lang === "bn" || lang === "en" ? lang : saved === "bn" ? "bn" : "en";
  const t = TXT[l];
  const bn = l === "bn";
  const roleTitle = (r: string) => (bn ? ROLE_BN[r as keyof typeof ROLE_BN].title : info[r].title);
  const area = (x: string) => (bn ? AREA_BN[x as keyof typeof AREA_BN] : x);
  const act = (x: string) => (bn ? ACTION_BN[x as keyof typeof ACTION_BN] : x);
  const grid = accessGrid(STAFF);
  const total = ACCESS_AREAS.reduce((n, a) => n + a.actions.length, 0);
  return (
    <main className="min-h-dvh bg-bg text-fg" lang={l}>
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-4">
        <BrandLockup />
        <div className="flex gap-2"><Link href={`/roles?lang=${bn ? "en" : "bn"}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>{t.other}</Link><Link href="/" className={buttonVariants({ variant: "secondary", size: "sm" })}>{t.home}</Link></div>
      </header>
      <section className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-8 sm:py-12">
        <h1 className="m-0 text-3xl font-bold tracking-tight sm:text-4xl">{t.h1}</h1>
        <p className="m-0 max-w-2xl leading-relaxed text-fg-muted">{t.intro(total, ACCESS_AREAS.length)}</p>
        <ul className="m-0 grid list-none gap-2 p-0 text-sm sm:grid-cols-3">
          <li className={card}><b>{t.c1[0]}</b>{t.c1[1]}</li>
          <li className={card}><b>{t.c2[0]}</b>{t.c2[1]}</li>
          <li className={card}><b>{t.c3[0]}</b>{t.c3[1]}</li>
        </ul>
      </section>

      <section className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-6" aria-labelledby="posts-h">
        <h2 id="posts-h" className="m-0 text-2xl font-bold tracking-tight">{t.posts}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {STAFF.map((r) => {
            const a = roleAccess(r) as Access;
            const n = a.areas.reduce((s, x) => s + x.can.length, 0);
            return (
              <details key={r} className={card}>
                <summary className="cursor-pointer list-none">
                  <span className="block text-lg font-semibold">{roleTitle(r)}</span>
                  <span className="block text-sm text-fg-muted">{bn ? ROLE_BN[r as keyof typeof ROLE_BN].summary : a.summary}</span>
                  <span className="mt-1 block text-xs text-fg-muted">{bn ? `${total}${t.of} ${n}টি ${t.actions} · ${t.tap}` : `${n} ${t.of} ${total} ${t.actions} · ${t.tap}`}</span>
                </summary>
                <div className="mt-2 grid gap-3 text-sm">
                  {a.areas.filter((x) => x.can.length).map((x) => (
                    <div key={x.id}><b>{area(x.title)}</b><ul className="m-0 ps-5">{x.can.map((c) => <li key={c}>{act(c)}</li>)}</ul></div>
                  ))}
                  <div><b>{t.limits}</b><ul className="m-0 ps-5">{(bn ? [...ROLE_BN[r as keyof typeof ROLE_BN].limits] : a.limits).map((x) => <li key={x}>{x}</li>)}</ul></div>
                  {a.invites.length ? <p className="m-0 text-xs text-fg-muted">{t.invite}: {a.invites.map((i) => roleTitle(i)).join(", ")}.</p> : null}
                </div>
              </details>
            );
          })}
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-6 pb-16" aria-labelledby="grid-h">
        <h2 id="grid-h" className="m-0 text-2xl font-bold tracking-tight">{t.glance}</h2>
        {grid.map((g) => (
          <div key={g.id} className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <caption className="p-3 text-start text-base font-semibold">{area(g.title)}</caption>
              <thead><tr><th scope="col" className="p-2 text-start font-medium text-fg-muted">{t.action}</th>{STAFF.map((r) => <th key={r} scope="col" className="p-2 text-center text-xs font-medium text-fg-muted">{bn ? ROLE_BN[r as keyof typeof ROLE_BN].title : short[r]}</th>)}</tr></thead>
              <tbody>
                {g.rows.map((row) => (
                  <tr key={row.label} className="border-t border-line">
                    <th scope="row" className="p-2 text-start font-normal">{act(row.label)}</th>
                    {row.allowed.map((ok, i) => <td key={STAFF[i]} className="p-2 text-center"><span aria-hidden="true">{ok ? "✓" : "–"}</span><span className="sr-only">{ok ? t.yes : t.no}</span></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        <p className="m-0 text-xs text-fg-muted">{t.foot}</p>
      </section>
    </main>
  );
}
