import { connectDb } from "@schoolos/db";
import { checkCron } from "@/server/cron-auth";
import { enqueueAllFeeReminders } from "@/server/fee-reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // the worker stops itself after 45s; leave headroom to finish the current send

// Called by a scheduler with `Authorization: Bearer $CRON_SECRET`.
export async function GET(req: Request) {
  const denied = checkCron(req);
  if (denied) return denied;
  await connectDb();
  return Response.json(await enqueueAllFeeReminders());
}
