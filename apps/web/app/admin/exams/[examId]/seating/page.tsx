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
import { frontRowProblems, getSeatingPlan, listAccommodations, seatingGaps } from "@/server/seating";
import { assignInvigilatorAction, clearSeatingAction, createSeatingRoomAction, generateSeatingAction, moveSeatAction, removeAccommodationAction, removeInvigilatorAction, setAccommodationAction } from "../../actions";

export const dynamic = "force-dynamic";

const KIND_BN: Record<string, string> = { FRONT_ROW: "সামনের সারি", EXTRA_TIME: "অতিরিক্ত সময়", SCRIBE: "লেখক সহায়তা", NEAR_DOOR: "দরজার কাছে" };

export default async function SeatingPage(props: { params: Promise<{ examId: string }> }) {
  const { examId } = await props.params;
  const actor = await resolveActiveMembership();
  await connectDb();
  if (!can(actor.role, "exams:write")) return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">Your role cannot plan seating.</p></Card>;
  const d = await getExamDetail(actor, examId);
  if (!d) return <><PageHeading title="Seating plan" description="" /><Card className="mb-4"><Notice tone="error">Exam not found.</Notice></Card></>;
  const [rooms, plan, duty, acc, misses, gaps] = await Promise.all([listRooms(actor), getSeatingPlan(actor, examId), getDuties(actor, examId), listAccommodations(actor, examId), frontRowProblems(actor, examId), seatingGaps(actor, examId)]);
  const needs = new Map<string, string[]>();
  for (const a of acc) needs.set(a.studentId, [...(needs.get(a.studentId) ?? []), KIND_BN[a.kind] ?? a.kind]);
  const missed = new Set(misses);
  const roomName = new Map(plan.map((r) => [r.roomId, r.name]));
  const usable = rooms.filter((r) => r.rows && r.columns);
  const locked = d.exam.status === "PUBLISHED";
  return (
    <>
      <PageHeading title={`Seating: ${d.exam.name}`} description="Choose rooms with a seat layout. Seats are filled row by row." />
      <p className="print:hidden"><Link href={`/admin/exams/${examId}`}>← Exam</Link></p>
      {!locked && can(actor.role, "rooms:write") ? (
        <Card className="mb-4 print:hidden">
          <h2 className="m-0 text-base font-semibold">নতুন কক্ষ</h2>
          <p className="m-0 text-xs text-fg-muted">আসন সংখ্যা = সারি × কলাম। কম আসন চাইলে “আসন সীমা” দিন।</p>
          <ActionForm action={createSeatingRoomAction} submitLabel="কক্ষ যোগ করুন" className="mt-2 grid gap-3 sm:grid-cols-2 [&_label]:grid [&_label]:gap-1 [&_label]:text-sm [&_label]:font-medium">
            <label>কক্ষের নাম<Input name="name" required maxLength={60} /></label>
            <label>ভবন (ঐচ্ছিক)<Input name="building" maxLength={60} /></label>
            <label>সারি<Input name="rows" type="number" min={1} max={60} required /></label>
            <label>কলাম<Input name="columns" type="number" min={1} max={60} required /></label>
            <label>আসন সীমা (ঐচ্ছিক)<Input name="capacity" type="number" min={1} max={1000} /></label>
          </ActionForm>
        </Card>
      ) : null}
      {gaps.stale || gaps.unseated ? <Notice tone="error">{gaps.unseated ? `${gaps.unseated} জন পরীক্ষার্থীর আসন নেই। ` : ""}{gaps.stale ? `${gaps.stale} জনের আসন বাতিল (শিক্ষার্থী আর এই পরীক্ষায় নেই)। ` : ""}পরিকল্পনা আবার তৈরি করুন।</Notice> : null}
      {locked ? <Notice tone="error">This exam is published. Seating is locked.</Notice> : (
        <Card className="mb-4 print:hidden">
          <h2 className="m-0 text-base font-semibold">Generate plan</h2>
          <p className="m-0 text-xs text-fg-muted">Replaces the current plan. Rooms need rows and columns (set them under Rooms). “শুধু ছেলে/মেয়ে” দিলে ওই কক্ষে কেবল সেই লিঙ্গের পরীক্ষার্থী বসবে; লিঙ্গ দেওয়া নেই এমন শিক্ষার্থী “সবাই” কক্ষে যাবে।</p>
          {usable.length ? (
            <ActionForm action={generateSeatingAction} submitLabel={plan.length ? "Regenerate plan" : "Generate plan"}>
              <input type="hidden" name="examId" value={examId} />
              <div className="flex flex-col gap-1">
                {usable.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" name="roomIds" value={r.id} /> {r.name} ({r.rows} × {r.columns}, আসন {r.capacity})</label>
                    <select name={`audience_${r.id}`} defaultValue="ALL" aria-label={`${r.name}: কারা বসবে`}><option value="ALL">সবাই</option><option value="MALE">শুধু ছেলে</option><option value="FEMALE">শুধু মেয়ে</option></select>
                  </div>
                ))}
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
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">বিশেষ প্রয়োজন</h2>
        <p className="m-0 text-xs text-fg-muted">“সামনের সারি” দিলে পরিকল্পনা তৈরির সময় ওই পরীক্ষার্থী প্রথম কক্ষের প্রথম সারিতে বসবে। বাকিগুলো কক্ষের তালিকায় ছাপা হয়।</p>
        {misses.length ? <Notice tone="error">{misses.length} জন পরীক্ষার্থীর সামনের সারির প্রয়োজন পূরণ হয়নি। পরিকল্পনা আবার তৈরি করুন বা আসন সরান।</Notice> : null}
        {locked ? null : (
          <div className="print:hidden">
            <ActionForm action={setAccommodationAction} submitLabel="যোগ করুন">
              <input type="hidden" name="examId" value={examId} />
              <Input name="studentNumber" placeholder="শিক্ষার্থী নম্বর" required />
              <select name="kind" required>{Object.entries(KIND_BN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <Input name="note" placeholder="টীকা (ঐচ্ছিক)" maxLength={200} />
            </ActionForm>
          </div>
        )}
        {acc.length ? (
          <div className="overflow-x-auto"><table><thead><tr><th>নম্বর</th><th>নাম</th><th>প্রয়োজন</th><th>টীকা</th><th className="print:hidden" /></tr></thead><tbody>
            {acc.map((a) => (
              <tr key={a.id}><td>{a.studentNumber}</td><td>{a.name}</td><td>{KIND_BN[a.kind] ?? a.kind}</td><td>{a.note}</td>
                <td className="print:hidden">{locked ? null : <ActionForm action={removeAccommodationAction} submitLabel="মুছুন" confirm="এই সুবিধাটি মুছবেন?"><input type="hidden" name="examId" value={examId} /><input type="hidden" name="accommodationId" value={a.id} /></ActionForm>}</td></tr>
            ))}
          </tbody></table></div>
        ) : <p className="m-0 text-sm text-fg-muted">কোনো বিশেষ প্রয়োজন নেই।</p>}
      </Card>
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
                  <td className="print:hidden">{locked ? null : <ActionForm action={removeInvigilatorAction} submitLabel="Remove" confirm="এই দায়িত্বটি সরাবেন?"><input type="hidden" name="examId" value={examId} /><input type="hidden" name="dutyId" value={x.id} /></ActionForm>}</td></tr>
              ))}
            </tbody></table></div>
          ) : <p className="m-0 text-sm text-fg-muted">No invigilators assigned yet.</p>}
        </Card>
      ) : null}
      {plan.length ? <p className="print:hidden"><PrintButton label="Print room plans" /></p> : null}
      {plan.map((r) => (
        <Card key={r.roomId} className="mb-4 break-inside-avoid">
          <h2 className="m-0 text-base font-semibold">{r.name} · {d.exam.name} · {r.seats.length} candidates</h2>
          <p className="m-0 text-xs text-fg-muted">সামনে বোর্ড ↑ · সারি {r.rows}, কলাম {r.columns}</p>
          <div className="overflow-x-auto">
            <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(r.columns, 1)}, minmax(3.5rem, 1fr))` }}>
              {Array.from({ length: r.rows * r.columns }, (_, i) => {
                const row = Math.floor(i / r.columns) + 1, col = (i % r.columns) + 1;
                const s = r.seats.find((x) => x.row === row && x.column === col);
                const tags = s ? needs.get(s.studentId) : undefined;
                const bad = s ? missed.has(s.studentId) : false;
                return (
                  <div key={i} title={s ? `${s.name}${tags ? " · " + tags.join(", ") : ""}` : "খালি"} className={`min-h-12 rounded border p-1 text-center text-xs ${s ? (bad ? "border-amber-500 bg-amber-500/20 text-fg" : "border-line bg-surface text-fg") : "border-dashed border-line text-fg-muted"}`}>
                    {s ? <><span className="block font-semibold">{s.roll}</span><span className="block truncate">{s.name}</span>{tags ? <span className="block text-[10px]">{tags.join(", ")}</span> : null}</> : <span aria-hidden>·</span>}
                  </div>
                );
              })}
            </div>
          </div>
          <details className="mt-2 print:hidden"><summary className="cursor-pointer text-xs text-fg-muted">তালিকা দেখুন</summary>
            <div className="overflow-x-auto"><table><thead><tr><th>সারি</th><th>আসন</th><th>নম্বর</th><th>নাম</th></tr></thead><tbody>
              {r.seats.map((s) => <tr key={`${s.row}-${s.column}`}><td>{s.row}</td><td>{s.column}</td><td>{s.roll}</td><td>{s.name}</td></tr>)}
            </tbody></table></div>
          </details>
        </Card>
      ))}
    </>
  );
}
