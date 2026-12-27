"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  attendanceSubmissionOf,
  parseAttendanceQueue,
  pendingAttendanceFor,
  pruneAttendanceQueue,
  rejectAttendanceItem,
  rejectedAttendanceFor,
  removeAttendanceItem,
} from "@schoolos/core";
import { submitAttendanceAction } from "@/app/admin/academics/attendance/actions";
import { Button } from "@/components/ui/button";
import { ATTENDANCE_QUEUE_EVENT, readAttendanceQueue, writeAttendanceQueue } from "@/lib/offline-attendance";

type Item = ReturnType<typeof parseAttendanceQueue>[number];

/** Sends attendance saved while offline, for the signed-in person only, and shows what is waiting or was refused. */
export type OfflineSyncLabels = { one: string; many: string; rejected: string; dismiss: string; refused: string };

export function OfflineSync({ actorKey, labels }: { actorKey: string; labels: OfflineSyncLabels }) {
  const router = useRouter();
  const running = useRef(false);
  const [pending, setPending] = useState(0);
  const [rejected, setRejected] = useState<Item[]>([]);
  const [sent, setSent] = useState(0);

  const refresh = useCallback(() => {
    const q = readAttendanceQueue();
    setPending(pendingAttendanceFor(q, actorKey).length);
    setRejected(rejectedAttendanceFor(q, actorKey));
  }, [actorKey]);

  const flush = useCallback(async () => {
    if (running.current || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
    running.current = true;
    try {
      let q = pruneAttendanceQueue(readAttendanceQueue(), Date.now());
      writeAttendanceQueue(q);
      for (const item of pendingAttendanceFor(q, actorKey)) {
        let res: { ok: boolean; error?: string };
        try {
          res = (await submitAttendanceAction(attendanceSubmissionOf(item))) as { ok: boolean; error?: string };
        } catch {
          break; // still offline or server down: keep everything, try again later
        }
        q = readAttendanceQueue(); // re-read: the roster may have queued something while we waited
        q = res.ok ? removeAttendanceItem(q, item) : rejectAttendanceItem(q, item, res.error ?? labels.refused);
        writeAttendanceQueue(q);
        if (res.ok) setSent((n) => n + 1);
      }
    } finally {
      running.current = false;
      refresh();
    }
  }, [actorKey, refresh, labels.refused]);

  useEffect(() => {
    const kick = () => { refresh(); void flush(); };
    kick();
    window.addEventListener("online", kick);
    window.addEventListener(ATTENDANCE_QUEUE_EVENT, kick);
    const t = window.setInterval(kick, 60_000);
    return () => { window.removeEventListener("online", kick); window.removeEventListener(ATTENDANCE_QUEUE_EVENT, kick); window.clearInterval(t); };
  }, [flush, refresh]);

  useEffect(() => { if (sent > 0) router.refresh(); }, [sent, router]);

  if (pending === 0 && rejected.length === 0) return null;
  return (
    <div className="mb-4 grid gap-2">
      {pending > 0 ? (
        <p role="status" className="m-0 rounded-[10px] bg-brand-soft p-3 text-sm text-brand">
          {pending === 1 ? labels.one : labels.many.replace("{n}", String(pending))}
        </p>
      ) : null}
      {rejected.map((r) => (
        <div key={`${r.sectionId}-${r.date}`} role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-err p-3 text-sm text-err">
          <span>{labels.rejected.replace("{date}", r.date).replace("{error}", r.error ?? "")}</span>
          <Button variant="secondary" onClick={() => { writeAttendanceQueue(removeAttendanceItem(readAttendanceQueue(), r)); refresh(); }}>{labels.dismiss}</Button>
        </div>
      ))}
    </div>
  );
}
