import { BrandLockup } from "@/components/brand-mark";
import { SignIn } from "@clerk/nextjs";

export default function Page() {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-4 bg-bg p-4">
      <BrandLockup className="text-lg text-fg" />
      <SignIn fallbackRedirectUrl="/admin/dashboard" />
    </main>
  );
}
