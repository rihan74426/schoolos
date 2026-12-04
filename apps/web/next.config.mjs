const pdfFonts = [
  "./node_modules/@fontsource/noto-sans/files/noto-sans-latin-*-normal.woff",
  "./node_modules/@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-*-normal.woff",
  "./node_modules/@fontsource/noto-sans-arabic/files/noto-sans-arabic-arabic-*-normal.woff",
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@schoolos/core", "@schoolos/i18n"],
  serverExternalPackages: ["@schoolos/db", "mongoose", "mongodb", "pdfkit"],
  // PDF fonts are read from disk at runtime, so they must be traced into the serverless bundle.
  outputFileTracingIncludes: Object.fromEntries(
    ["marksheet", "routine", "admit-cards"].map((doc) => [`/admin/exams/[examId]/${doc}`, pdfFonts]),
  ),
};

export default nextConfig;
