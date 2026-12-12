import type { Metadata } from "next";
import { BrandMark } from "@/components/brand-mark";

export const metadata: Metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-6 text-center text-fg">
      <div className="grid max-w-sm justify-items-center gap-3">
        <BrandMark className="h-16 w-auto" />
        <h1 className="m-0 text-2xl font-bold">You are offline</h1>
        <p className="m-0 text-fg-muted">SchoolOS needs a connection to show school records. Nothing you saved is lost. Reconnect and try again.</p>
        <p lang="bn" className="m-0 text-fg-muted">ইন্টারনেট সংযোগ নেই। সংযোগ ফিরলে আবার চেষ্টা করুন। আপনার সংরক্ষিত কোনো তথ্য হারায়নি।</p>
        <a href="/admin/dashboard" className="mx-auto inline-flex min-h-tap items-center rounded-[10px] bg-grad px-5 font-semibold text-white">Try again</a>
      </div>
    </main>
  );
}
