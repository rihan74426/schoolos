"use client";

import { sessionEndDate } from "@schoolos/core";
import { Button } from "@/components/ui/button";

/** Fills the form's end date from its start date: 3, 6 or 12 months, never past the academic year. */
export function SessionButtons({ months = [3, 6, 12], labels }: { months?: number[]; labels: { length: string; months: string } }) {
  function fill(e: React.MouseEvent<HTMLButtonElement>, m: number) {
    const form = e.currentTarget.form;
    const start = form?.elements.namedItem("startsOn") as HTMLInputElement | null;
    const end = form?.elements.namedItem("endsOn") as HTMLInputElement | null;
    if (!start?.value || !end) return;
    const next = sessionEndDate(start.value, m);
    end.value = end.max && next > end.max ? end.max : next;
  }
  return (
    <div className="wide flex flex-wrap items-center gap-2 text-sm">
      <span className="text-fg-muted">{labels.length}</span>
      {months.map((m) => <Button key={m} type="button" variant="secondary" onClick={(e) => fill(e, m)}>{labels.months.replace("{n}", String(m))}</Button>)}
    </div>
  );
}
