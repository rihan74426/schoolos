import Link from "next/link";
import type { Actor } from "@/server/auth";
import { unreadNoticeCount } from "@/server/inapp";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

/** Header link to the inbox with the unread count. Rendered inside Suspense so the page never waits for it. */
export async function NoticeBell({ actor }: { actor: Pick<Actor, "institutionId" | "membershipId"> }) {
  const unread = await unreadNoticeCount(actor as Actor);
  const t = makeT(await getMessages());
  return (
    <Link href="/admin/inbox" aria-label={unread ? t("inboxUnread", { n: unread }) : t("inboxTitle")} title={t("inboxTitle")} className="relative inline-flex size-9 items-center justify-center rounded-md text-base hover:bg-surface-2">
      <span aria-hidden>🔔</span>
      {unread ? <span className="absolute -end-0.5 -top-0.5 min-w-4 rounded-full bg-err px-1 text-center text-[10px] font-bold leading-4 text-white">{unread > 9 ? "9+" : unread}</span> : null}
    </Link>
  );
}
