import { BrandMark } from "@/components/brand-mark";
import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { connectDb } from "@schoolos/db";
import { buttonVariants, Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { previewInvitation } from "@/server/invitations";
import { acceptInviteAction } from "./actions";

export const dynamic = "force-dynamic";
// The token is in the URL: never leak it through the Referer header.
export const metadata: Metadata = { title: "Join your school", referrer: "no-referrer", robots: { index: false } };

export default async function JoinPage(props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const { token } = params;
  await connectDb();
  const preview = await previewInvitation(token);

  if (!preview) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg p-4">
        <Card className="mx-auto grid w-full max-w-md gap-3 p-6">
          <h1 className="m-0 text-xl font-bold">Invitation not valid</h1>
          <p className="m-0 text-sm text-fg-muted">This link has expired, was already used, or was cancelled. Ask your school to send a new one.</p>
        </Card>
      </main>
    );
  }

  const { userId } = await auth();
  const back = encodeURIComponent(`/join/${token}`);
  const role = preview.role.replace(/_/g, " ").toLowerCase();

  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-4">
      <Card className="mx-auto grid w-full max-w-md gap-3 p-6">
        <p className="m-0 mb-2 text-xs font-bold tracking-[0.12em] text-fg-muted">YOU ARE INVITED</p>
        <BrandMark className="mb-3 h-10 w-auto" />
        <h1 className="m-0 text-xl font-bold">Welcome to {preview.institutionName}</h1>
        <p className="m-0 text-sm text-fg-muted">
          {preview.inviteeNote ? `${preview.inviteeNote} — ` : ""}you have been invited to join as <strong>{role}</strong>.
        </p>
        {preview.children.length ? (
          <p className="m-0 text-sm">
            You will see: <strong>{preview.children.join(", ")}</strong>. Not your child? Do not join; tell the school office.
          </p>
        ) : null}
        {userId ? (
          <form action={acceptInviteAction}>
            <input type="hidden" name="token" value={token} />
            <Button type="submit" className="w-full">Join {preview.institutionName}</Button>
          </form>
        ) : (
          <>
            <Link className={buttonVariants({ className: "w-full" })} href={`/sign-up?redirect_url=${back}`}>Create account to join</Link>
            <p className="m-0 text-xs text-fg-muted">Already have an account? <Link className="text-sm font-semibold text-brand" href={`/sign-in?redirect_url=${back}`}>Sign in</Link></p>
          </>
        )}
      </Card>
    </main>
  );
}
