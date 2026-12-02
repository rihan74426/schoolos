import { connectDb } from "@schoolos/db";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "next/link";
import { requireGuardian } from "@/server/auth";
import { getMySmsConsent, listMyChildren } from "@/server/guardian";
import { ActionForm } from "@/components/admin/action-form";
import { setMySmsConsentAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "My children" };

export default async function GuardianHome() {
  await connectDb();
  const actor = await requireGuardian();
  const [{ guardianName, children }, sms] = await Promise.all([listMyChildren(actor), getMySmsConsent(actor)]);
  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-4 md:p-8">
      <h1 className="m-0 text-xl font-bold">{guardianName ? `Welcome, ${guardianName}` : "Welcome"}</h1>
      {children.length === 0 ? (
        <EmptyState title="No children linked yet">Ask the school office to link your child to your account.</EmptyState>
      ) : (
        children.map((c) => (
          <Card key={c.id}>
            <h2><Link href={`/guardian/${c.id}`} className="text-brand">{c.name}</Link></h2>
            <p className="m-0 text-sm text-fg-muted">
              {c.section} · ID {c.number}{c.relationship ? ` · ${c.relationship}` : ""}
            </p>
            {c.status !== "ACTIVE" ? <Badge>{c.status.toLowerCase()}</Badge> : null}
          </Card>
        ))
      )}
      {sms ? (
        <Card>
          <h2>SMS alerts</h2>
          <p className="m-0 mb-3 text-sm text-fg-muted">
            {sms.sms ? "On: the school may text you about absences." : "Off: the school will not text you."}
            {!sms.hasPhone ? " No mobile number on file; ask the school office." : ""}
          </p>
          {sms.sms || sms.hasPhone ? (
            <ActionForm action={setMySmsConsentAction} submitLabel={sms.sms ? "Turn off" : "Turn on SMS alerts"}>
              <input type="hidden" name="sms" value={sms.sms ? "false" : "true"} />
            </ActionForm>
          ) : null}
        </Card>
      ) : null}
    </main>
  );
}
