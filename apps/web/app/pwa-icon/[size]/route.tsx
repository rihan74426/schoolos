import { ImageResponse } from "next/og";
import { BRAND_MARK_DATA_URL, BRAND_MARK_RATIO } from "@/lib/brand-mark-data";

// App icon for the install prompt and home screen: the SchoolOS mark on white.
// The school's own logo is private to its members, so it is never used here.
const SIZES = new Set([192, 512]);

export async function GET(req: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size);
  if (!SIZES.has(size)) return new Response(null, { status: 404 });
  const maskable = new URL(req.url).searchParams.get("maskable") === "1";
  const width = size * (maskable ? 0.5 : 0.78); // maskable icons need a safe zone
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain img elements */}
        <img src={BRAND_MARK_DATA_URL} alt="" width={width} height={width * BRAND_MARK_RATIO} />
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=31536000, immutable" } },
  );
}
