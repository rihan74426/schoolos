const pdfFonts = [
  "./node_modules/@fontsource/josefin-sans/files/josefin-sans-latin-*-normal.woff",
  "./node_modules/@fontsource/hind-siliguri/files/hind-siliguri-bengali-*-normal.woff",
  "./node_modules/@fontsource/hind-siliguri/files/hind-siliguri-latin-*-normal.woff",
  "./node_modules/@fontsource/noto-kufi-arabic/files/noto-kufi-arabic-arabic-*-normal.woff",
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async headers() {
    // The worker file must never be served stale, or an update never reaches installed apps.
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] }];
  },
  transpilePackages: ["@schoolos/core", "@schoolos/i18n"],
  serverExternalPackages: ["@schoolos/db", "mongoose", "mongodb", "pdfkit"],
  // PDF fonts are read from disk at runtime, so they must be traced into the serverless bundle.
  outputFileTracingIncludes: Object.fromEntries([
    ...["marksheet", "routine", "admit-cards", "admit-list/pdf"].map((doc) => [`/admin/exams/[examId]/${doc}`, pdfFonts]),
    ["/admin/papers/[paperId]/pdf", pdfFonts],
    ...["class-pdf", "teacher-pdf", "department-pdf"].map((doc) => [`/admin/academics/schedule/${doc}`, pdfFonts]),
  ]),
};

export default nextConfig;
