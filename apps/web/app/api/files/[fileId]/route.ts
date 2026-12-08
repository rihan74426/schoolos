import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { deleteFile, fileDownload } from "@/server/files";

export const dynamic = "force-dynamic";

// Redirects to a 60-second signed link. The bucket is never public.
export async function GET(_: Request, ctx: { params: Promise<{ fileId: string }> }) {
  try {
    await connectDb();
    const actor = await requirePermission("files:read");
    const r = await fileDownload(actor, (await ctx.params).fileId);
    if (!r.ok) return Response.json({ error: r.error }, { status: 404 });
    return new Response(null, { status: 302, headers: { Location: r.url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export async function DELETE(_: Request, ctx: { params: Promise<{ fileId: string }> }) {
  try {
    await connectDb();
    const actor = await requirePermission("files:write");
    const r = await deleteFile(actor, (await ctx.params).fileId);
    return r.ok ? new Response(null, { status: 204 }) : Response.json({ error: r.error }, { status: 404 });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
