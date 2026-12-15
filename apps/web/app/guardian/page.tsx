import { connectDb } from "@schoolos/db";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "next/link";
import { requireGuardian } from "@/server/auth";
import { getMessages } from "@/lib/locale";
import { fill } from "@/lib/tour-text";
import { getMySmsConsent, listMyChildren, listMyNotices } from "@/server/guardian";
import { ActionForm } from "@/components/admin/action-form";
import { setMySmsConsentAction } from "./actions";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getMessages()).gTitle }; }

export default async function GuardianHome() {
  await connectDb();
  const actor = await requireGuardian();
  const m = await getMessages();
  const [{ guardianName, children }, sms, notices] = await Promise.all([listMyChildren(actor), getMySmsConsent(actor), listMyNotices(actor)]);
  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-4 md:p-8">
      <h1 className="m-0 text-xl font-bold">{guardianName ? fill(m.gWelcomeName, { name: guardianName }) : m.gWelcome}</h1>
      {children.length === 0 ? (
        <EmptyState title={m.gNoChildrenTitle}>{m.gNoChildrenBody}</EmptyState>
      ) : (
        children.map((c) => (
          <Card key={c.id}>
            <h2 className="m-0 text-base font-semibold"><Link href={`/guardian/${c.id}`} className="text-brand">{c.name}</Link></h2>
            <p className="m-0 text-sm text-fg-muted">
              {fill(m.gIdLine, { section: c.section, number: c.number })}{c.relationship ? fill(m.gRelLine, { relationship: c.relationship }) : ""}
            </p>
            {c.status !== "ACTIVE" ? <Badge>{m[`gStatus_${c.status}`] ?? c.status.toLowerCase()}</Badge> : null}
          </Card>
        ))
      )}
      {notices.length ? (
        <Card>
          <h2 className="m-0 text-base font-semibold">{m.gNotices}</h2>
          <div className="grid gap-3">
            {notices.map((n) => (
              <div key={n.id}>
                <p className="m-0 font-semibold">{n.title}</p>
                <p className="m-0 text-xs text-fg-muted">{new Date(n.at).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka" })}</p>
                <p className="m-0 mt-1 whitespace-pre-line text-sm">{n.body}</p>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
      {sms ? (
        <Card>
          <h2 className="m-0 text-base font-semibold">{m.gSms}</h2>
          <p className="m-0 mb-3 text-sm text-fg-muted">
            {sms.sms ? m.gSmsOn : m.gSmsOff}
            {!sms.hasPhone ? m.gNoPhone : ""}
          </p>
          {sms.sms || sms.hasPhone ? (
            <ActionForm action={setMySmsConsentAction} submitLabel={sms.sms ? m.gSmsTurnOff : m.gSmsTurnOn}>
              <input type="hidden" name="sms" value={sms.sms ? "false" : "true"} />
            </ActionForm>
          ) : null}
        </Card>
      ) : null}
    </main>
  );
}
