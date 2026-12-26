import { connectDb } from "@schoolos/db";
import { AuthError, resolveActiveMembership } from "@/server/auth";
import { getLogo } from "@/server/logo";

export const dynamic = "force-dynamic";

// The active school's logo for its own signed-in members (staff and guardians). Bytes were validated as PNG/JPEG on upload.
export async function GET(req: Request) {
  try {
    await connectDb();
    const actor = await resolveActiveMembership();
    const logo = await getLogo(actor.institutionId);
    if (!logo) return new Response(null, { status: 404 });
    const etag = `"${logo.sha256}"`;
    const headers = { ETag: etag, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" };
    if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    return new Response(new Uint8Array(logo.bytes), { headers: { ...headers, "Content-Type": logo.contentType } });
  } catch (error) {
    if (error instanceof AuthError) return new Response(null, { status: error.status });
    // resolveActiveMembership redirects when there is no school yet; an image request should get a plain 401, not a page.
    if (typeof (error as { digest?: unknown })?.digest === "string" && (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")) return new Response(null, { status: 401 });
    throw error;
  }
}
