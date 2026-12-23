import Link from "next/link";
import { APPLICATION_STATUSES, can, nextStatuses } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { resolveActiveMembership } from "@/server/auth";
import { listApplications } from "@/server/admissions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { changeStatusAction, convertApplicationAction, createApplicationAction } from "./actions";

export const dynamic = "force-dynamic";
const LABEL: Record<string, string> = { APPLIED: "Applied", SHORTLISTED: "Shortlisted", ACCEPTED: "Accepted", REJECTED: "Rejected", WITHDRAWN: "Withdrawn", ENROLLED: "Enrolled" };

export default async function AdmissionsPage(props: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const sp = await props.searchParams;
  const actor = await resolveActiveMembership();
  await connectDb();
  if (!can(actor.role, "admissions:write")) return <Card><p className="m-0 text-sm text-fg-muted">Your role cannot view admissions.</p></Card>;
  const t = makeT(await getMessages());
  const canDecide = can(actor.role, "admissions:decide");
  const data = await listApplications(actor, { status: sp.status, page: Number(sp.page) || 1 });
  const active = APPLICATION_STATUSES.includes(sp.status as never) ? sp.status : "";

  return (
    <>
      <PageHeading title="Admissions" description="Applications entered by staff. No documents or photos are stored yet." />
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">New application</h2>
        <ActionForm action={createApplicationAction} submitLabel="Add application">
          <label>Child&apos;s first name<Input name="firstName" maxLength={60} required /></label>
          <label>Family name (optional)<Input name="lastName" maxLength={60} /></label>
          <label>Date of birth (optional)<Input name="dateOfBirth" type="date" /></label>
          <label>{t("genderOptional")}<Select name="gender" defaultValue=""><option value="">—</option><option value="MALE">{t("genderMale")}</option><option value="FEMALE">{t("genderFemale")}</option></Select></label>
          <label>Class applied for
            <Select name="gradeLevelId" required defaultValue=""><option value="" disabled>Choose…</option>{data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </label>
          <label>Guardian name<Input name="guardianName" maxLength={100} required /></label>
          <label>Guardian mobile<Input name="phone" inputMode="tel" placeholder="01XXXXXXXXX" required /></label>
          <label>Relationship<Input name="relationship" defaultValue="Father" maxLength={30} /></label>
          <label>Guardian email (optional)<Input name="email" type="email" /></label>
          <label className="wide">Note (optional)<Input name="note" maxLength={500} /></label>
        </ActionForm>
      </Card>

      <Card>
        <nav className="mb-3 flex flex-wrap gap-2 text-sm" aria-label="Filter by status">
          <Link className={!active ? "font-bold text-brand" : "text-fg-muted"} href="/admin/admissions">All</Link>
          {APPLICATION_STATUSES.map((s) => (
            <Link key={s} className={active === s ? "font-bold text-brand" : "text-fg-muted"} href={`/admin/admissions?status=${s}`}>{LABEL[s]} ({data.counts[s] ?? 0})</Link>
          ))}
        </nav>
        {data.applications.length === 0 ? <p className="m-0 text-sm text-fg-muted">No applications here.</p> : (
          <ul className="m-0 grid list-none gap-3 p-0">
            {data.applications.map((a) => {
              const moves = (nextStatuses(a.status) as string[]).filter((s) => canDecide || (s !== "ACCEPTED" && s !== "REJECTED"));
              return (
                <li key={a.id} className="grid gap-2 rounded-xl border border-line p-3">
                  <p className="m-0 flex flex-wrap items-center gap-2"><strong>{a.name}</strong><Badge>{LABEL[a.status] ?? a.status}</Badge><span className="text-sm text-fg-muted">{a.className} · {a.at}</span></p>
                  <p className="m-0 text-sm text-fg-muted">{a.guardian} · {a.phone}{a.note ? ` · ${a.note}` : ""}{a.reason ? ` · Reason: ${a.reason}` : ""}</p>
                  {a.studentId ? <Link className="text-sm font-semibold text-brand" href={`/admin/students/${a.studentId}`}>Open student</Link> : null}
                  {moves.length ? (
                    <ActionForm action={changeStatusAction} submitLabel="Update" className="grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-end [&_label]:grid [&_label]:gap-1 [&_label]:text-sm [&_label]:font-medium">
                      <input type="hidden" name="applicationId" value={a.id} />
                      <label>Move to<Select name="status" defaultValue={moves[0]}>{moves.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}</Select></label>
                      <label>Reason (needed to reject or withdraw)<Input name="reason" maxLength={300} /></label>
                    </ActionForm>
                  ) : null}
                  {a.status === "ACCEPTED" ? (
                    <ActionForm action={convertApplicationAction} submitLabel="Create student" className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end [&_label]:grid [&_label]:gap-1 [&_label]:text-sm [&_label]:font-medium">
                      <input type="hidden" name="applicationId" value={a.id} />
                      <label>Student number<Input name="studentNumber" maxLength={30} required /></label>
                      <label>Section (optional)<Select name="sectionId" defaultValue=""><option value="">Enrol later</option>{a.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
                    </ActionForm>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {data.applications.length === data.pageSize ? <p className="mt-3 text-sm"><Link className="font-semibold text-brand" href={`/admin/admissions?${active ? `status=${active}&` : ""}page=${data.page + 1}`}>Next page →</Link></p> : null}
      </Card>
    </>
  );
}
