const pdfFonts = [
  "./node_modules/@fontsource/josefin-sans/files/josefin-sans-latin-*-normal.woff",
  "./node_modules/@fontsource/hind-siliguri/files/hind-siliguri-bengali-*-normal.woff",
  "./node_modules/@fontsource/hind-siliguri/files/hind-siliguri-latin-*-normal.woff",
  "./node_modules/@fontsource/noto-kufi-arabic/files/noto-kufi-arabic-arabic-*-normal.woff",
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@schoolos/core", "@schoolos/i18n"],
  serverExternalPackages: ["@schoolos/db", "mongoose", "mongodb", "pdfkit"],
  // PDF fonts are read from disk at runtime, so they must be traced into the serverless bundle.
  outputFileTracingIncludes: Object.fromEntries([
    ...["marksheet", "routine", "admit-cards"].map((doc) => [`/admin/exams/[examId]/${doc}`, pdfFonts]),
    ["/admin/papers/[paperId]/pdf", pdfFonts],
    ...["class-pdf", "teacher-pdf", "department-pdf"].map((doc) => [`/admin/academics/schedule/${doc}`, pdfFonts]),
  ]),
};

export default nextConfig;
