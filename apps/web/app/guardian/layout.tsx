import { UserButton } from "@clerk/nextjs";
import { SchoolLogo } from "@/components/school-logo";
import { PwaRegister } from "@/components/pwa-register";
import { LanguageSwitch } from "@/components/language-switch";
import { getLocale, getMessages } from "@/lib/locale";

export default async function GuardianLayout({ children }: { children: React.ReactNode }) {
  const [locale, m] = await Promise.all([getLocale(), getMessages()]);
  return (
    <>
      <header className="mx-auto flex max-w-2xl items-center justify-between p-3 md:px-8">
        <SchoolLogo className="size-10 rounded-md object-contain" fallback={<span />} />
        <div className="flex items-center gap-2">
          <LanguageSwitch current={locale} label={m.language} />
          <PwaRegister label={m.pwaInstall} />
          <UserButton />
        </div>
      </header>
      {children}
    </>
  );
}
