import "./tokens.css";
import "./tailwind.css";
import { ClerkProvider } from "@clerk/nextjs";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import type { Viewport } from "next";
import { Hind_Siliguri, Josefin_Sans, Noto_Kufi_Arabic } from "next/font/google";
import { localeDirections, locales } from "@schoolos/i18n";

const latin = Josefin_Sans({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-latin", display: "swap" });
const bengali = Hind_Siliguri({ subsets: ["bengali"], weight: ["400", "600", "700"], variable: "--font-bengali", display: "swap", preload: false });
const arabic = Noto_Kufi_Arabic({ subsets: ["arabic"], variable: "--font-arabic", display: "swap", preload: false });

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f7fb" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1220" },
  ],
};

export const metadata = {
  applicationName: "SchoolOS",
  appleWebApp: { capable: true, title: "SchoolOS", statusBarStyle: "default" as const },
  icons: { icon: "/pwa-icon/192", apple: "/pwa-icon/192" },
  title: {
    default: "SchoolOS Admin",
    template: "%s | SchoolOS Admin",
  },
  description: "School operations management portal",
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const requestedLocale = (await cookies()).get("schoolos-locale")?.value;
  const locale =
    requestedLocale &&
    Object.prototype.hasOwnProperty.call(locales, requestedLocale)
      ? (requestedLocale as keyof typeof locales)
      : "en";

  const themeCookie = (await cookies()).get("schoolos-theme")?.value;
  const theme = themeCookie === "light" || themeCookie === "dark" ? themeCookie : undefined;

  return (
    <ClerkProvider>
      <html lang={locale} dir={localeDirections[locale]} data-theme={theme}>
        <body
          className={`locale-${locale} ${latin.variable} ${bengali.variable} ${arabic.variable}`}
        >{children}</body>
      </html>
    </ClerkProvider>
  );
}
