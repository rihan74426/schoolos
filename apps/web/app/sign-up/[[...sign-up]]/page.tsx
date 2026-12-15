import { BrandLockup } from "@/components/brand-mark";
import { SignUp } from "@clerk/nextjs";

export default function Page() {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-4 bg-bg p-4">
      <BrandLockup className="text-lg text-fg" />
      <SignUp fallbackRedirectUrl="/admin/dashboard" />
    </main>
  );
}
