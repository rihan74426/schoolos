import { BrandMark } from "@/components/brand-mark";
import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { connectDb } from "@schoolos/db";
import { buttonVariants, Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { previewInvitation } from "@/server/invitations";
import { acceptInviteAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";
// The token is in the URL: never leak it through the Referer header.
export async function generateMetadata(): Promise<Metadata> {
  const t = makeT(await getMessages());
  return { title: t("jnMeta"), referrer: "no-referrer", robots: { index: false } };
}

export default async function JoinPage(props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const { token } = params;
  const t = makeT(await getMessages());
  await connectDb();
  const preview = await previewInvitation(token);

  if (!preview) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg p-4">
        <Card className="mx-auto grid w-full max-w-md gap-3 p-6">
          <h1 className="m-0 text-xl font-bold">{t("jnInvalid")}</h1>
          <p className="m-0 text-sm text-fg-muted">{t("jnInvalidBody")}</p>
        </Card>
      </main>
    );
  }

  const { userId } = await auth();
  const back = encodeURIComponent(`/join/${token}`);
  const role = t(`role_${preview.role}`);

  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-4">
      <Card className="mx-auto grid w-full max-w-md gap-3 p-6">
        <p className="m-0 mb-2 text-xs font-bold tracking-[0.12em] text-fg-muted">{t("jnTag")}</p>
        <BrandMark className="mb-3 h-10 w-auto" />
        <h1 className="m-0 text-xl font-bold">{t("jnWelcome", { school: preview.institutionName })}</h1>
        <p className="m-0 text-sm text-fg-muted">
          {preview.inviteeNote ? t("jnInvitedNote", { note: preview.inviteeNote, role }) : t("jnInvited", { role })}
        </p>
        {preview.children.length ? (
          <p className="m-0 text-sm">
            {t("jnSee", { names: preview.children.join(", ") })}
          </p>
        ) : null}
        {userId ? (
          <form action={acceptInviteAction}>
            <input type="hidden" name="token" value={token} />
            <Button type="submit" className="w-full">{t("jnJoin", { school: preview.institutionName })}</Button>
          </form>
        ) : (
          <>
            <Link className={buttonVariants({ className: "w-full" })} href={`/sign-up?redirect_url=${back}`}>{t("jnCreate")}</Link>
            <p className="m-0 text-xs text-fg-muted">{t("jnHave")} <Link className="text-sm font-semibold text-brand" href={`/sign-in?redirect_url=${back}`}>{t("jnSignIn")}</Link></p>
          </>
        )}
      </Card>
    </main>
  );
}
