import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { PrintButton } from "@/components/admin/print-button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { resolveActiveMembership } from "@/server/auth";
import { getExamDetail } from "@/server/exams";
import { listRooms } from "@/server/rooms";
import { getDuties } from "@/server/invigilation";
import { getSeatingPlan } from "@/server/seating";
import { assignInvigilatorAction, clearSeatingAction, generateSeatingAction, moveSeatAction, removeInvigilatorAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function SeatingPage(props: { params: Promise<{ examId: string }> }) {
  const { examId } = await props.params;
  const actor = await resolveActiveMembership();
  await connectDb();
  if (!can(actor.role, "exams:write")) return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">Your role cannot plan seating.</p></Card>;
  const d = await getExamDetail(actor, examId);
  if (!d) return <><PageHeading title="Seating plan" description="" /><Card className="mb-4"><Notice tone="error">Exam not found.</Notice></Card></>;
  const [rooms, plan, duty] = await Promise.all([listRooms(actor), getSeatingPlan(actor, examId), getDuties(actor, examId)]);
  const roomName = new Map(plan.map((r) => [r.roomId, r.name]));
  const usable = rooms.filter((r) => r.rows && r.columns);
  const locked = d.exam.status === "PUBLISHED";
  return (
    <>
      <PageHeading title={`Seating: ${d.exam.name}`} description="Choose rooms with a seat layout. Seats are filled row by row." />
      <p className="print:hidden"><Link href={`/admin/exams/${examId}`}>← Exam</Link></p>
      {locked ? <Notice tone="error">This exam is published. Seating is locked.</Notice> : (
        <Card className="mb-4 print:hidden">
          <h2 className="m-0 text-base font-semibold">Generate plan</h2>
          <p className="m-0 text-xs text-fg-muted">Replaces the current plan. Rooms need rows and columns (set them under Rooms).</p>
          {usable.length ? (
            <ActionForm action={generateSeatingAction} submitLabel={plan.length ? "Regenerate plan" : "Generate plan"}>
              <input type="hidden" name="examId" value={examId} />
              <div className="flex flex-col gap-1">
                {usable.map((r) => <label key={r.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="roomIds" value={r.id} /> {r.name} ({r.rows} × {r.columns}, capacity {r.capacity})</label>)}
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="separateSections" defaultChecked /> Mix sections so neighbours differ</label>
            </ActionForm>
          ) : <Notice tone="error">No room has a seat layout yet. Add rows and columns on the Rooms page.</Notice>}
        </Card>
      )}
      {plan.length && !locked ? (
        <Card className="mb-4 print:hidden">
          <h2 className="m-0 text-base font-semibold">Move one candidate</h2>
          <ActionForm action={moveSeatAction} submitLabel="Move">
            <input type="hidden" name="examId" value={examId} />
            <Input name="studentNumber" placeholder="Student number" required />
            <select name="roomId" required>{plan.map((r) => <option key={r.roomId} value={r.roomId}>{r.name}</option>)}</select>
            <Input name="row" type="number" min={1} placeholder="Row" required />
            <Input name="column" type="number" min={1} placeholder="Column" required />
          </ActionForm>
          <ActionForm action={clearSeatingAction} submitLabel="Clear plan"><input type="hidden" name="examId" value={examId} /></ActionForm>
        </Card>
      ) : null}
      {plan.length ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">Invigilators</h2>
          {!duty.slots.length ? <Notice tone="error">Give papers a date and time first. Duties follow paper times.</Notice> : !locked ? (
            <div className="print:hidden">
              <ActionForm action={assignInvigilatorAction} submitLabel="Assign">
                <input type="hidden" name="examId" value={examId} />
                <select name="slot" required>{duty.slots.map((s) => <option key={`${s.date}|${s.startTime}|${s.endTime}`} value={`${s.date}|${s.startTime}|${s.endTime}`}>{s.date} {s.startTime}-{s.endTime}</option>)}</select>
                <select name="roomId" required>{plan.map((r) => <option key={r.roomId} value={r.roomId}>{r.name}</option>)}</select>
                <select name="membershipId" required>{duty.staff.map((m) => <option key={m.membershipId} value={m.membershipId}>{m.name}</option>)}</select>
              </ActionForm>
            </div>
          ) : null}
          {duty.duties.length ? (
            <div className="overflow-x-auto"><table><thead><tr><th>Date</th><th>Time</th><th>Room</th><th>Invigilator</th><th className="print:hidden" /></tr></thead><tbody>
              {duty.duties.map((x) => (
                <tr key={x.id}><td>{x.date}</td><td>{x.startTime}-{x.endTime}</td><td>{roomName.get(x.roomId) ?? "Room"}</td><td>{x.name}</td>
                  <td className="print:hidden">{locked ? null : <ActionForm action={removeInvigilatorAction} submitLabel="Remove"><input type="hidden" name="examId" value={examId} /><input type="hidden" name="dutyId" value={x.id} /></ActionForm>}</td></tr>
              ))}
            </tbody></table></div>
          ) : <p className="m-0 text-sm text-fg-muted">No invigilators assigned yet.</p>}
        </Card>
      ) : null}
      {plan.length ? <p className="print:hidden"><PrintButton label="Print room plans" /></p> : null}
      {plan.map((r) => (
        <Card key={r.roomId} className="mb-4 break-inside-avoid">
          <h2 className="m-0 text-base font-semibold">{r.name} · {d.exam.name} · {r.seats.length} candidates</h2>
          <div className="overflow-x-auto"><table><thead><tr><th>Row</th><th>Seat</th><th>Roll / number</th><th>Name</th></tr></thead><tbody>
            {r.seats.map((s) => <tr key={`${s.row}-${s.column}`}><td>{s.row}</td><td>{s.column}</td><td>{s.roll}</td><td>{s.name}</td></tr>)}
          </tbody></table></div>
        </Card>
      ))}
    </>
  );
}
