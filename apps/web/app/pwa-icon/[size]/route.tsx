import { ImageResponse } from "next/og";

// App icon for the install prompt and home screen. Generic mark: the school's own logo is private to its members, so it is not used here.
const SIZES = new Set([192, 512]);

export async function GET(req: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size);
  if (!SIZES.has(size)) return new Response(null, { status: 404 });
  const maskable = new URL(req.url).searchParams.get("maskable") === "1";
  const inner = maskable ? size * 0.5 : size * 0.62; // maskable icons need a safe zone
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg, #3156d3, #7c5cff)" }}>
        <div style={{ width: inner, height: inner, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: inner * 0.22, background: "rgba(255,255,255,0.16)", color: "#fff", fontSize: inner * 0.62, fontWeight: 700 }}>S</div>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=31536000, immutable" } },
  );
}
