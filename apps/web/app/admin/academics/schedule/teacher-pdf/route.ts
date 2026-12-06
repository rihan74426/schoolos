import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { exportTeacherRoutinePdf } from "@/server/routine-documents";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// teacher routine PDF. Needs structure:read; the service narrows it further by role.
export async function GET(req: Request) {
  try {
    await connectDb();
    const actor = await requirePermission("structure:read");
    const url = new URL(req.url);
    const effect = url.searchParams.get("effect") || undefined;
    const r = await exportTeacherRoutinePdf(actor, url.searchParams.get("teacher") || undefined, { department: url.searchParams.get("department") || undefined, effect, logo: url.searchParams.get("logo") || undefined });
    if (!r.ok) return Response.json({ error: r.error }, { status: 404 });
    return new Response(new Uint8Array(r.pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="teacher-routine.pdf"', "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
