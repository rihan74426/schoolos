import { WEEKDAY_NAMES } from "@schoolos/core";
import { dataTable, tableWrap } from "@/lib/form-classes";

type Slot = { weekday: number; period: number; subject: string; teacher?: string; section?: string; room?: string; roomOwn?: boolean };
type Shape = { weekdays: number[]; periods: number };

/** Read-only weekly grid: rows = periods, columns = school days. Server component, utilities only. */
export function TimetableGrid({ shape, slots, labels }: { shape: Shape; slots: Slot[]; labels?: { period: string; weekdays: string[] } }) {
  const byKey = new Map(slots.map((s) => [`${s.weekday}:${s.period}`, s]));
  return (
    <div className={tableWrap}>
      <table className={dataTable}>
        <thead>
          <tr>
            <th scope="col">{labels?.period ?? "Period"}</th>
            {shape.weekdays.map((d) => <th scope="col" key={d}>{labels?.weekdays[d] ?? WEEKDAY_NAMES[d]}</th>)}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: shape.periods }, (_, i) => i + 1).map((p) => (
            <tr key={p}>
              <th scope="row">{p}</th>
              {shape.weekdays.map((d) => {
                const s = byKey.get(`${d}:${p}`);
                return (
                  <td key={d}>
                    {s ? (
                      <>
                        <span className="font-semibold text-fg">{s.subject}</span>
                        {s.section ? <span className="block text-xs text-fg-muted">{s.section}</span> : null}
                        {s.teacher ? <span className="block text-xs text-fg-muted">{s.teacher}</span> : null}
                        {s.room ? <span className={`block text-xs ${s.roomOwn ? "font-semibold text-brand" : "text-fg-muted"}`}>{s.room}</span> : null}
                      </>
                    ) : <span className="text-fg-muted">—</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
