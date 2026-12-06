import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { exportDepartmentRoutinePdf } from "@/server/routine-documents";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Department master routines for leadership. Needs timetable:write (checked again in the service).
export async function GET(req: Request) {
  try {
    await connectDb();
    const actor = await requirePermission("timetable:write");
    const url = new URL(req.url);
    const r = await exportDepartmentRoutinePdf(actor, url.searchParams.get("department") || "all", url.searchParams.get("effect") || undefined, url.searchParams.get("logo") || undefined);
    if (!r.ok) return Response.json({ error: r.error }, { status: 404 });
    return new Response(new Uint8Array(r.pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="department-routine.pdf"', "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
