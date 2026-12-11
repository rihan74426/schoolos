import { UserButton } from "@clerk/nextjs";
import { SchoolLogo } from "@/components/school-logo";
import { PwaRegister } from "@/components/pwa-register";

export default function GuardianLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="mx-auto flex max-w-2xl items-center justify-between p-3 md:px-8">
        <SchoolLogo className="size-10 rounded-md object-contain" fallback={<span />} />
        <div className="flex items-center gap-2">
          <PwaRegister />
          <UserButton />
        </div>
      </header>
      {children}
    </>
  );
}
