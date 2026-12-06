import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { exportMarksheetPdf } from "@/server/marksheet-export";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Class marksheet as a PDF download. Needs exams:read; scoped like the results page; every download is audited.
export async function GET(req: Request, ctx: { params: Promise<{ examId: string }> }) {
  try {
    await connectDb();
    const actor = await requirePermission("exams:read");
    const { examId } = await ctx.params;
    const section = new URL(req.url).searchParams.get("section") ?? undefined;
    const r = await exportMarksheetPdf(actor, examId, section || undefined, new URL(req.url).searchParams.get("logo") || undefined);
    if (!r.ok) return Response.json({ error: r.error }, { status: 404 });
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="marksheet-v${r.version}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
