import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMinor } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { dataTable, tableWrap } from "@/lib/form-classes";
import { requireGuardian } from "@/server/auth";
import { getMessages } from "@/lib/locale";
import { fill } from "@/lib/tour-text";
import { getChildAttendance, getChildInvoices, getChildHifz, getChildResults, getChildTimetable } from "@/server/guardian";
import { TimetableGrid } from "@/components/admin/timetable-grid";

export const dynamic = "force-dynamic";

export default async function ChildPage(props: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await props.params;
  await connectDb();
  const actor = await requireGuardian();
  const m = await getMessages();
  const statusLabel = (s: string) => ({ PRESENT: m.gPresent, LATE: m.gLate, ABSENT: m.gAbsent, EXCUSED: m.gExcused } as Record<string, string>)[s] ?? s.toLowerCase();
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
      <Link href="/guardian" className="text-sm font-semibold text-brand"><span aria-hidden="true" className="inline-block rtl:rotate-180">←</span> {m.gBack}</Link>

      {timetable.shape && timetable.slots.length ? (
        <Card>
          <h2 className="m-0 text-base font-semibold">{m.gTimetable}</h2>
          <TimetableGrid shape={timetable.shape} slots={timetable.slots} labels={{ period: m.gPeriod, weekdays: [0, 1, 2, 3, 4, 5, 6].map((d) => m[`gWeekday${d}`]) }} />
        </Card>
      ) : null}

      {hifz.recent.length ? (
        <Card>
          <h2 className="m-0 text-base font-semibold">{m.gHifz}</h2>
          <p className="m-0 mb-2 text-sm text-fg-muted">{fill(m.gHifzSummary, { pages: hifz.pagesMemorized, paras: hifz.parasCompleted })}{hifz.last ? fill(m.gHifzLatest, { para: hifz.last.para, page: hifz.last.page }) : ""}</p>
          <ul className="m-0 grid list-none gap-1 p-0 text-sm">
            {hifz.recent.slice(0, 10).map((r, i) => (
              <li key={i}>{r.date} · {r.kind === "SABAQ" ? m.gSabaq : r.kind === "SABQI" ? m.gSabqi : m.gManzil} · {r.fromPage === r.toPage ? fill(m.gParaPage, { para: r.para, page: r.fromPage }) : fill(m.gParaPages, { para: r.para, from: r.fromPage, to: r.toPage })}{r.mistakes !== null ? ` · ${fill(m.gMistakes, { n: r.mistakes })}` : ""}{r.rating ? ` · ${m[`gRating_${r.rating}`] ?? r.rating}` : ""}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <h2 className="m-0 text-base font-semibold">{m.gAttendance}</h2>
        <p className="m-0 text-sm text-fg-muted">
          {m.gPresent} {attendance.summary.present} · {m.gLate} {attendance.summary.late} · {m.gAbsent} {attendance.summary.absent} · {m.gExcused} {attendance.summary.excused}
        </p>
        {attendance.days.length ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {attendance.days.slice(0, 30).map((d) => (
              <Badge key={d.date}>{d.date.slice(5)} {statusLabel(d.status)}</Badge>
            ))}
          </div>
        ) : null}
      </Card>

      <Card>
        <h2 className="m-0 text-base font-semibold">{m.gFees}</h2>
        {invoices.length ? (
          <div className={tableWrap}>
            <table className={dataTable}>
              <thead><tr><th>{m.gColMonth}</th><th>{m.gColDue}</th><th>{m.gColTotal}</th><th>{m.gColBalance}</th><th>{m.gColStatus}</th></tr></thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td>{i.period}</td><td>{i.dueDate}</td><td>{formatMinor(i.totalMinor)}</td><td>{formatMinor(i.balanceMinor)}</td>
                    <td>{i.balanceMinor === 0 ? m.gPaid : i.overdue ? m.gOverdue : m.gStatusDue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title={m.gNoInvoices} />}
      </Card>

      <Card>
        <h2 className="m-0 text-base font-semibold">{m.gResults}</h2>
        {results.length ? (
          <ul className="m-0 grid list-none gap-2 p-0 text-sm">
            {results.map((r) => {
              const row = r.result as { grade?: string; percent?: number; gpa?: number | null; passed?: boolean };
              return (
                <li key={r.examId}>
                  <strong>{r.name}</strong>{r.term ? ` · ${r.term}` : ""}: {row.grade ?? "—"} · {row.percent ?? "—"}%{row.gpa != null ? ` · ${fill(m.gGpa, { gpa: row.gpa })}` : ""} · {row.passed ? m.gPass : m.gFail}
                </li>
              );
            })}
          </ul>
        ) : <EmptyState title={m.gNoResults} />}
      </Card>
    </main>
  );
}
