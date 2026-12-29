import "./tokens.css";
import "./tailwind.css";
import { ClerkProvider } from "@clerk/nextjs";
import { cookies } from "next/headers";
import { pickLocale } from "@/lib/locale-pick";
import type { ReactNode } from "react";
import type { Viewport } from "next";
import { Hind_Siliguri, Josefin_Sans, Noto_Kufi_Arabic } from "next/font/google";
import { localeDirections, locales } from "@schoolos/i18n";
import { ActionMessages } from "@/components/action-messages";
import { messagePairs } from "@/lib/action-msg";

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
  const cookieStore = await cookies();
  const locale = pickLocale((name) => cookieStore.get(name)?.value);

  const themeCookie = cookieStore.get("schoolos-theme")?.value;
  const theme = themeCookie === "light" || themeCookie === "dark" ? themeCookie : undefined;

  const pairs = messagePairs(locales.en as Record<string, string>, locales[locale] as Record<string, string>);

  return (
    <ClerkProvider>
      <html lang={locale} dir={localeDirections[locale]} data-theme={theme}>
        <body
          className={`locale-${locale} ${latin.variable} ${bengali.variable} ${arabic.variable}`}
        ><ActionMessages pairs={pairs}>{children}</ActionMessages></body>
      </html>
    </ClerkProvider>
  );
}
