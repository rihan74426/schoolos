import { NextResponse } from "next/server";
import { pingDb, supportsTransactions } from "@schoolos/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await pingDb();
    const transactions = await supportsTransactions();
    // Production without transactions would silently lose atomicity: fail the health check.
    if (!transactions && process.env.NODE_ENV === "production" && process.env.ALLOW_STANDALONE_MONGO !== "true") {
      return NextResponse.json({ ok: false, service: "schoolos-web", database: "up", transactions: false }, { status: 503 });
    }
    return NextResponse.json({
      ok: true,
      service: "schoolos-web",
      database: "up",
      transactions,
    });
  } catch {
    return NextResponse.json(
      { ok: false, service: "schoolos-web", database: "down" },
      { status: 503 },
    );
  }
}
