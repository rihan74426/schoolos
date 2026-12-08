import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { exportAttendanceCsv } from "@/server/attendance-report";

export const dynamic = "force-dynamic";

// ?from=YYYY-MM-DD&to=YYYY-MM-DD[&section=<id>], at most 92 days. Needs attendance:report; audited.
export async function GET(req: Request) {
  try {
    await connectDb();
    const actor = await requirePermission("attendance:report");
    const p = new URL(req.url).searchParams;
    const from = p.get("from") ?? "", to = p.get("to") ?? "";
    const r = await exportAttendanceCsv(actor, { from, to, sectionId: p.get("section") ?? undefined });
    if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
    return new Response(`﻿${r.csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="attendance-${from}-to-${to}.csv"`, "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
