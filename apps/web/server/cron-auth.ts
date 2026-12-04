import { timingSafeEqual } from "node:crypto";

/** Bearer check for scheduler routes. Returns an error Response to send back, or null when the caller is allowed. */
export function checkCron(req: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(new Uint8Array(given), new Uint8Array(expected))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
