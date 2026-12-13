import { z } from "zod";
import { attendanceStatusSchema } from "./attendance-workflow.js";

// Offline attendance queue (pure logic; the browser keeps the list in localStorage).
// Only new submissions are queued, never corrections (they need a reason and a live window).
// An item holds ids and statuses only: no student names, no school data.

export const QUEUE_MAX_AGE_MS = 3 * 24 * 3_600_000; // older than this is dropped, the register is stale
export const QUEUE_MAX_ITEMS = 30;

const itemSchema = z.object({
  actorKey: z.string().min(1).max(64), // membership id: an item only ever sends for the person who queued it
  sectionId: z.string().min(1).max(64),
  date: z.string().date(),
  records: z.array(z.object({ studentId: z.string().min(1).max(64), status: attendanceStatusSchema })).min(1).max(500),
  queuedAt: z.number().int().positive(),
  state: z.enum(["PENDING", "REJECTED"]),
  error: z.string().max(300).optional(), // why the server refused it
});

/** Read whatever is in storage. Anything malformed is dropped, never thrown. */
export function parseQueue(raw) {
  let data;
  try { data = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return []; }
  if (!Array.isArray(data)) return [];
  return data.flatMap((x) => { const r = itemSchema.safeParse(x); return r.success ? [r.data] : []; });
}

const same = (a, b) => a.actorKey === b.actorKey && a.sectionId === b.sectionId && a.date === b.date;

/** Add a submission. A newer one for the same person, section and day replaces the older one. */
export function enqueue(queue, input, now) {
  const item = itemSchema.parse({ ...input, queuedAt: now, state: "PENDING" });
  const rest = queue.filter((q) => !same(q, item));
  return [...rest, item].slice(-QUEUE_MAX_ITEMS);
}

/** Drop items that are too old. */
export function prune(queue, now) {
  return queue.filter((q) => now - q.queuedAt <= QUEUE_MAX_AGE_MS);
}

/** Items this person should send now, oldest first. Other people's items are never touched. */
export function pendingFor(queue, actorKey) {
  return queue.filter((q) => q.actorKey === actorKey && q.state === "PENDING").sort((a, b) => a.queuedAt - b.queuedAt);
}

export function rejectedFor(queue, actorKey) {
  return queue.filter((q) => q.actorKey === actorKey && q.state === "REJECTED");
}

export function remove(queue, item) {
  return queue.filter((q) => !same(q, item));
}

/** Keep a refused item visible (with the reason) instead of retrying it forever or losing it silently. */
export function reject(queue, item, error) {
  return queue.map((q) => (same(q, item) ? { ...q, state: "REJECTED", error: String(error).slice(0, 300) } : q));
}

/** The exact payload for submitAttendanceAction. */
export function toSubmission(item) {
  return { sectionId: item.sectionId, date: item.date, records: item.records };
}
