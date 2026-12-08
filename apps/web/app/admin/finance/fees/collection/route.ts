import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { exportCollectionCsv } from "@/server/fee-report";

export const dynamic = "force-dynamic";

// ?from=YYYY-MM-DD&to=YYYY-MM-DD[&method=CASH|BANK|BKASH|NAGAD|OTHER], at most 366 days. Needs fees:read; audited.
export async function GET(req: Request) {
  try {
    await connectDb();
    const actor = await requirePermission("fees:read");
    const p = new URL(req.url).searchParams;
    const from = p.get("from") ?? "", to = p.get("to") ?? "";
    const r = await exportCollectionCsv(actor, { from, to, method: p.get("method") ?? undefined });
    if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
    return new Response(`﻿${r.csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="collection-${from}-to-${to}.csv"`, "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
