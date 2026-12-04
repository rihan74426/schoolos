import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMinor } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { dataTable, tableWrap } from "@/lib/form-classes";
import { requireGuardian } from "@/server/auth";
import { getChildAttendance, getChildInvoices, getChildResults, getChildTimetable } from "@/server/guardian";
import { TimetableGrid } from "@/components/admin/timetable-grid";

export const dynamic = "force-dynamic";

export default async function ChildPage(props: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await props.params;
  await connectDb();
  const actor = await requireGuardian();
  const [attendance, invoices, results, timetable] = await Promise.all([
    getChildAttendance(actor, studentId),
    getChildInvoices(actor, studentId),
    getChildResults(actor, studentId),
    getChildTimetable(actor, studentId),
  ]);
  if (!attendance || !invoices || !results || !timetable) notFound(); // not your child, or not found: same answer

  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-4 md:p-8">
      <Link href="/guardian" className="text-sm font-semibold text-brand">← My children</Link>

      {timetable.shape && timetable.slots.length ? (
        <Card>
          <h2>Timetable</h2>
          <TimetableGrid shape={timetable.shape} slots={timetable.slots} />
        </Card>
      ) : null}

      <Card>
        <h2>Attendance</h2>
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
        <h2>Fees</h2>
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
        <h2>Results</h2>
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
