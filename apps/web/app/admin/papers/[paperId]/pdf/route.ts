import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { exportPaperPdf } from "@/server/papers";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// ?logo=top|watermark|both|none, ?draft=1 for a REVIEW/DRAFT preview. Scope is enforced in the service.
export async function GET(req: Request, ctx: { params: Promise<{ paperId: string }> }) {
  try {
    await connectDb();
    const actor = await requirePermission("papers:read");
    const { paperId } = await ctx.params;
    const url = new URL(req.url);
    const r = await exportPaperPdf(actor, paperId, { logo: url.searchParams.get("logo") || undefined, draft: url.searchParams.get("draft") === "1" });
    if (!r.ok) return Response.json({ error: r.error }, { status: 404 });
    return new Response(new Uint8Array(r.pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="paper-${encodeURIComponent(r.name) || "paper"}.pdf"`, "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
