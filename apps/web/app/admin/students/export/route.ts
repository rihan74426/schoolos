import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { exportStudentsCsv } from "@/server/student-export";

export const dynamic = "force-dynamic";

// ?section=<id>&status=ACTIVE|WITHDRAWN|all&q=<search>. Needs student:export; every download is audited.
export async function GET(req: Request) {
  try {
    await connectDb();
    const actor = await requirePermission("student:export");
    const url = new URL(req.url);
    const { csv, today } = await exportStudentsCsv(actor, { sectionId: url.searchParams.get("section") ?? undefined, status: url.searchParams.get("status") ?? undefined, q: url.searchParams.get("q") ?? undefined });
    return new Response(`﻿${csv}`, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="students-${today}.csv"`, "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
