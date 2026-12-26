"use client";

import { useState, useTransition } from "react";
import { resolveUncertainAction } from "@/app/admin/communications/log/actions";
import { Button } from "@/components/ui/button";

/** Resend or dismiss a message whose send is uncertain. Resend can text a guardian twice, so it asks first. */
export function UncertainButtons({ id, labels }: { id: string; labels: { again: string; dismiss: string; confirm: string; failed: string } }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const run = (decision: "RESEND" | "DISMISS") => {
    if (decision === "RESEND" && !window.confirm(labels.confirm)) return;
    start(async () => { const r = await resolveUncertainAction(id, decision); setError(r.ok ? "" : r.error ?? labels.failed); });
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" disabled={pending} onClick={() => run("RESEND")}>{labels.again}</Button>
      <Button variant="ghost" disabled={pending} onClick={() => run("DISMISS")}>{labels.dismiss}</Button>
      {error ? <p role="alert" className="m-0 w-full text-sm text-err">{error}</p> : null}
    </div>
  );
}
