import { connectDb } from "@schoolos/db";
import { AuthError, requirePermission } from "@/server/auth";
import { exportArrearsCsv } from "@/server/invoices";

export const dynamic = "force-dynamic";

// Overdue invoices as a CSV (opens in Excel). Needs fees:read; every download is audited.
export async function GET() {
  try {
    await connectDb();
    const actor = await requirePermission("fees:read");
    const { csv, today } = await exportArrearsCsv(actor);
    return new Response(`﻿${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="arrears-${today}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
