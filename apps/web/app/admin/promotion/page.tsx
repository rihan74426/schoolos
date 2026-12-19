import Link from "next/link";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/server/auth";
import { promotionOverview } from "@/server/promotion";

export const dynamic = "force-dynamic";

export default async function PromotionPage(props: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await props.searchParams;
  const actor = await requirePermission("promotion:manage");
  await connectDb();
  const o = await promotionOverview(actor, sp.from);
  const fromId = sp.from ?? o.years.find((y) => y.current)?.id ?? o.years[0]?.id ?? "";
  const toId = sp.to && sp.to !== fromId ? sp.to : o.years.find((y) => y.id !== fromId)?.id ?? "";
  return (
    <>
      <PageHeading title="Year-end promotion" description="Review each section, then move students into the new year. Nothing moves until you apply." />
      <Card className="mb-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">Move from
            <select name="from" defaultValue={fromId}>{o.years.map((y) => <option key={y.id} value={y.id}>{y.name}{y.current ? " (current)" : ""}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 text-sm">Move into
            <select name="to" defaultValue={toId}>{o.years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select>
          </label>
          <button type="submit" className="rounded-md border px-3 py-1.5 text-sm">Show sections</button>
        </form>
        {o.years.length < 2 ? <p className="mt-3 mb-0 text-sm text-fg-muted">Create the new academic year first (Institution setup), with its sections for each class.</p> : null}
      </Card>
      <Card className="mb-4">
        {o.sections.length ? (
          <div className="overflow-x-auto"><table><thead><tr><th>Class</th><th>Section</th><th>Waiting</th><th /></tr></thead><tbody>
            {o.sections.map((s) => (
              <tr key={s.id}><td>{s.grade}</td><td>{s.name}</td><td>{s.waiting ? `${s.waiting} student(s)` : "Done"}</td>
                <td>{s.waiting && toId ? <Link href={`/admin/promotion/${s.id}?from=${fromId}&to=${toId}`}>Review</Link> : null}</td></tr>
            ))}
          </tbody></table></div>
        ) : <p className="m-0 text-sm text-fg-muted">No sections in that year.</p>}
      </Card>
    </>
  );
}
