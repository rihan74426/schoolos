import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMinor } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { dataTable, tableWrap } from "@/lib/form-classes";
import { requireGuardian } from "@/server/auth";
import { getChildAttendance, getChildInvoices, getChildHifz, getChildResults, getChildTimetable } from "@/server/guardian";
import { TimetableGrid } from "@/components/admin/timetable-grid";

export const dynamic = "force-dynamic";

export default async function ChildPage(props: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await props.params;
  await connectDb();
  const actor = await requireGuardian();
  const [attendance, invoices, results, timetable, hifz] = await Promise.all([
    getChildAttendance(actor, studentId),
    getChildInvoices(actor, studentId),
    getChildResults(actor, studentId),
    getChildTimetable(actor, studentId),
    getChildHifz(actor, studentId),
  ]);
  if (!attendance || !invoices || !results || !timetable || !hifz) notFound(); // not your child, or not found: same answer

  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-4 md:p-8">
      <Link href="/guardian" className="text-sm font-semibold text-brand">← My children</Link>

      {timetable.shape && timetable.slots.length ? (
        <Card>
          <h2 className="m-0 text-base font-semibold">Timetable</h2>
          <TimetableGrid shape={timetable.shape} slots={timetable.slots} />
        </Card>
      ) : null}

      {hifz.recent.length ? (
        <Card>
          <h2 className="m-0 text-base font-semibold">Hifz</h2>
          <p className="m-0 mb-2 text-sm text-fg-muted">{hifz.pagesMemorized} pages memorized · {hifz.parasCompleted} paras complete{hifz.last ? ` · latest: para ${hifz.last.para}, page ${hifz.last.page}` : ""}</p>
          <ul className="m-0 grid list-none gap-1 p-0 text-sm">
            {hifz.recent.slice(0, 10).map((r, i) => (
              <li key={i}>{r.date} · {r.kind === "SABAQ" ? "Sabaq" : r.kind === "SABQI" ? "Sabqi" : "Manzil"} · para {r.para}, {r.fromPage === r.toPage ? `page ${r.fromPage}` : `pages ${r.fromPage}–${r.toPage}`}{r.mistakes !== null ? ` · ${r.mistakes} mistakes` : ""}{r.rating ? ` · ${r.rating[0] + r.rating.slice(1).toLowerCase()}` : ""}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <h2 className="m-0 text-base font-semibold">Attendance</h2>
        <p className="m-0 text-sm text-fg-muted">
          Present {attendance.summary.present} · Late {attendance.summary.late} · Absent {attendance.summary.absent} · Excused {attendance.summary.excused}
        </p>
        {attendance.days.length ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {attendance.days.slice(0, 30).map((d) => (
              <Badge key={d.date}>{d.date.slice(5)} {d.status.toLowerCase()}</Badge>
            ))}
          </div>
        ) : null}
      </Card>

      <Card>
        <h2 className="m-0 text-base font-semibold">Fees</h2>
        {invoices.length ? (
          <div className={tableWrap}>
            <table className={dataTable}>
              <thead><tr><th>Month</th><th>Due</th><th>Total</th><th>Balance</th><th>Status</th></tr></thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td>{i.period}</td><td>{i.dueDate}</td><td>{formatMinor(i.totalMinor)}</td><td>{formatMinor(i.balanceMinor)}</td>
                    <td>{i.balanceMinor === 0 ? "Paid" : i.overdue ? "Overdue" : "Due"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title="No invoices yet." />}
      </Card>

      <Card>
        <h2 className="m-0 text-base font-semibold">Results</h2>
        {results.length ? (
          <ul className="m-0 grid list-none gap-2 p-0 text-sm">
            {results.map((r) => {
              const row = r.result as { grade?: string; percent?: number; gpa?: number | null; passed?: boolean };
              return (
                <li key={r.examId}>
                  <strong>{r.name}</strong>{r.term ? ` · ${r.term}` : ""}: {row.grade ?? "—"} · {row.percent ?? "—"}%{row.gpa != null ? ` · GPA ${row.gpa}` : ""} · {row.passed ? "Pass" : "Fail"}
                </li>
              );
            })}
          </ul>
        ) : <EmptyState title="No published results yet." />}
      </Card>
    </main>
  );
}
