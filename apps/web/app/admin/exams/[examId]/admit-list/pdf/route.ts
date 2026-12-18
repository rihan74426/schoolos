import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { MAX_LIST_BYTES, admitCardsFromList } from "@/server/admit-list";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// POST a list (.xlsx or .csv) plus optional address, phone and term line. ?preview=1 returns the parsed rows as JSON; otherwise the PDF.
// The list is not stored. Needs exams:any-section.
export async function POST(req: Request, ctx: { params: Promise<{ examId: string }> }) {
  try {
    await connectDb();
    const actor = await requirePermission("exams:any-section");
    const { examId } = await ctx.params;
    const preview = new URL(req.url).searchParams.get("preview") === "1";
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "Choose a file." }, { status: 400 });
    if (file.size > MAX_LIST_BYTES) return Response.json({ error: "The file is too large (limit 1 MB)." }, { status: 400 });
    const str = (k: string) => String(form.get(k) ?? "");
    const r = await admitCardsFromList(actor, examId, { name: file.name, bytes: Buffer.from(await file.arrayBuffer()), address: str("address"), phone: str("phone"), termLine: str("termLine"), logo: str("logo") || null }, preview);
    if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
    if (preview || !r.pdf) return Response.json({ rows: r.rows, warnings: r.warnings });
    return new Response(new Uint8Array(r.pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="admit-cards.pdf"', "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
