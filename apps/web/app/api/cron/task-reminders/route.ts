import { connectDb, Institution } from "@schoolos/db";
import { checkCron } from "@/server/cron-auth";
import { remindDueTasks } from "@/server/tasks";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called by a scheduler with `Authorization: Bearer $CRON_SECRET`. One in-app note per assignee per task per school day.
export async function GET(req: Request) {
  const denied = checkCron(req);
  if (denied) return denied;
  await connectDb();
  const ids = (await Institution.find({}).distinct("_id")) as unknown[];
  const totals = { schools: 0, reminded: 0, failed: 0 };
  const stopAt = Date.now() + 45_000;
  for (const id of ids) {
    if (Date.now() > stopAt) break;
    try { totals.reminded += (await remindDueTasks(id)).reminded; totals.schools += 1; }
    catch (error) { totals.failed += 1; console.error("task reminders failed", String(id), error instanceof Error ? error.message : error); }
  }
  return Response.json(totals);
}
