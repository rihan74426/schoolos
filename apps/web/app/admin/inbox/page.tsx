import Link from "next/link";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { noticeText } from "@/lib/notice-text";
import { requirePermission } from "@/server/auth";
import { myNotices } from "@/server/inapp";
import { markAllReadAction, markReadAction } from "./actions";

export const dynamic = "force-dynamic";

const when = (iso: string) => new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(iso));

export default async function InboxPage() {
  const actor = await requirePermission("tasks:work");
  await connectDb();
  const notices = await myNotices(actor);
  const unread = notices.filter((n) => !n.read).length;
  return (
    <>
      <PageHeading title="বিজ্ঞপ্তি" description="কাজের আমন্ত্রণ ও আপডেট এখানে দেখা যাবে। ৯০ দিন পর মুছে যায়।" />
      {unread ? (
        <div className="mb-4"><ActionForm action={markAllReadAction} submitLabel={`সব পড়া হয়েছে (${unread})`}><span /></ActionForm></div>
      ) : null}
      {notices.length ? (
        <ul className="m-0 grid list-none gap-2 p-0">
          {notices.map((n) => (
            <li key={n.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface p-3 shadow-card ${n.read ? "text-fg-muted" : "text-fg"}`}>
              <div className="min-w-0">
                <p className={`m-0 text-sm ${n.read ? "" : "font-semibold"}`}>{n.read ? null : <Badge tone="brand">নতুন</Badge>} {noticeText(n.kind)}</p>
                <p className="m-0 truncate text-sm"><Link href="/admin/tasks" className="font-medium text-brand">{n.title || "কাজ"}</Link></p>
                <p className="m-0 text-xs text-fg-muted">{when(n.at)}</p>
              </div>
              {n.read ? null : (
                <ActionForm action={markReadAction} submitLabel="পড়া হয়েছে">
                  <input type="hidden" name="noticeId" value={n.id} />
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      ) : <EmptyState title="কোনো বিজ্ঞপ্তি নেই" />}
    </>
  );
}
