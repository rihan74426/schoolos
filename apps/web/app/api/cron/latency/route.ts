import mongoose from "mongoose";
import { connectDb } from "@schoolos/db";
import { checkCron } from "@/server/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Does this function sit near the database? Call with `Authorization: Bearer $CRON_SECRET`.
// Returns only timings and the platform region: no hostnames, ids or data. Each database round trip costs about
// this much, and a page makes 5 to 20 of them, so a median above ~30 ms points to a region mismatch.
let warm = false;

export async function GET(req: Request) {
  const denied = checkCron(req);
  if (denied) return denied;
  const wasWarm = warm;
  const t0 = performance.now();
  await connectDb();
  const connectMs = Math.round(performance.now() - t0);
  warm = true;
  const timeOne = async (run: () => Promise<unknown>) => { const s = performance.now(); await run(); return performance.now() - s; };
  const ping = () => mongoose.connection.db?.admin().ping();
  // A fresh function opens its pool connections on first use (each costs several round trips), so measure a few
  // pings to settle first and report the first one separately.
  const firstPingMs = Math.round(await timeOne(async () => ping()));
  for (let i = 0; i < 4; i++) await ping();
  const samples: number[] = [];
  for (let i = 0; i < 7; i++) samples.push(await timeOne(async () => ping()));
  // One real indexed read (no data returned): the cost of an actual query, not just a ping.
  const readMs = Math.round(await timeOne(async () => mongoose.connection.db?.collection("institutions").findOne({}, { projection: { _id: 1 } })));
  samples.sort((a, b) => a - b);
  const median = Math.round(samples[3] ?? 0);
  return Response.json({
    functionRegion: process.env.VERCEL_REGION ?? "unknown",
    coldStart: !wasWarm,
    connectMs,
    firstPingMs,
    pingMedianMs: median,
    readMs,
    pingMaxMs: Math.round(samples[samples.length - 1] ?? 0),
    verdict: median <= 15 ? "close: same region or nearby" : median <= 30 ? "acceptable" : "far: move the function region next to the Atlas primary (or the reverse)",
  });
}
