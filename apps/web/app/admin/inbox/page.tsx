import Link from "next/link";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { noticeText } from "@/lib/notice-text";
import { getLocale, getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { requirePermission } from "@/server/auth";
import { myNotices } from "@/server/inapp";
import { markAllReadAction, markReadAction } from "./actions";

export const dynamic = "force-dynamic";

const TAGS: Record<string, string> = { en: "en-GB", bn: "bn-BD", ar: "ar" };
const noticeHref = (kind: string, id: string) => (kind === "APPLICATION_RECEIVED" ? "/admin/admissions" : kind.startsWith("DUTY_") ? `/admin/exams/${id}` : "/admin/tasks");
const when = (iso: string, locale: string) => new Intl.DateTimeFormat(TAGS[locale] ?? "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(iso));

export default async function InboxPage() {
  const actor = await requirePermission("tasks:work");
  await connectDb();
  const locale = await getLocale();
  const t = makeT(await getMessages());
  const notices = await myNotices(actor);
  const unread = notices.filter((n) => !n.read).length;
  return (
    <>
      <PageHeading title={t("inboxTitle")} description={t("inboxSub")} />
      {unread ? (
        <div className="mb-4"><ActionForm action={markAllReadAction} submitLabel={t("inboxMarkAll", { n: unread })}><span /></ActionForm></div>
      ) : null}
      {notices.length ? (
        <ul className="m-0 grid list-none gap-2 p-0">
          {notices.map((n) => (
            <li key={n.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface p-3 shadow-card ${n.read ? "text-fg-muted" : "text-fg"}`}>
              <div className="min-w-0">
                <p className={`m-0 text-sm ${n.read ? "" : "font-semibold"}`}>{n.read ? null : <Badge tone="brand">{t("inboxNew")}</Badge>} {noticeText(n.kind, t)}</p>
                <p className="m-0 truncate text-sm"><Link href={noticeHref(n.kind, n.taskId)} className="font-medium text-brand">{n.title || t("inboxTask")}</Link></p>
                <p className="m-0 text-xs text-fg-muted">{when(n.at, locale)}</p>
              </div>
              {n.read ? null : (
                <ActionForm action={markReadAction} submitLabel={t("inboxMarkRead")}>
                  <input type="hidden" name="noticeId" value={n.id} />
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      ) : <EmptyState title={t("inboxEmpty")} />}
    </>
  );
}
