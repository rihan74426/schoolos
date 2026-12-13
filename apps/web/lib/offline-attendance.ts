import { enqueueAttendance, parseAttendanceQueue } from "@schoolos/core";

// The queue lives in this browser only (ids and statuses, no names). Every call is wrapped: storage can be blocked or full.
const KEY = "schoolos-attendance-queue-v1";
export const ATTENDANCE_QUEUE_EVENT = "schoolos:attendance-queue";

export function readAttendanceQueue() {
  try { return parseAttendanceQueue(window.localStorage.getItem(KEY)); } catch { return []; }
}

export function writeAttendanceQueue(queue: ReturnType<typeof readAttendanceQueue>) {
  try {
    if (queue.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(queue));
  } catch { /* blocked or full: nothing more to do */ }
}

/** Save a register for later. Returns false when it could not be stored, so the caller can say so. */
export function queueAttendance(input: { actorKey: string; sectionId: string; date: string; records: Array<{ studentId: string; status: string }> }): boolean {
  try {
    const next = enqueueAttendance(readAttendanceQueue(), input, Date.now());
    window.localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(ATTENDANCE_QUEUE_EVENT));
    return true;
  } catch { return false; }
}
