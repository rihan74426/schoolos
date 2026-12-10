import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { MAX_FILE_BYTES, uploadFile } from "@/server/files";

export const dynamic = "force-dynamic";

// multipart: file, purpose, [entityType, entityId]. Bytes are sniffed server-side; the client's type is ignored.
export async function POST(req: Request) {
  try {
    await connectDb();
    const actor = await requirePermission("files:write");
    const length = Number(req.headers.get("content-length") ?? 0);
    if (length > MAX_FILE_BYTES + 64 * 1024) return Response.json({ error: "File too large" }, { status: 413 });
    const fd = await req.formData();
    const file = fd.get("file");
    if (!(file instanceof File)) return Response.json({ error: "Choose a file" }, { status: 400 });
    if (file.size > MAX_FILE_BYTES) return Response.json({ error: "File too large" }, { status: 413 }); // before arrayBuffer()
    const r = await uploadFile(actor, {
      purpose: String(fd.get("purpose") ?? ""), entityType: String(fd.get("entityType") ?? "") || undefined, entityId: String(fd.get("entityId") ?? "") || undefined,
      name: file.name, bytes: new Uint8Array(await file.arrayBuffer()),
    });
    return r.ok ? Response.json({ id: r.id }, { status: 201 }) : Response.json({ error: r.error }, { status: 400 });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
