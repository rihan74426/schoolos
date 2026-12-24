import { Notice } from "@/components/ui/notice";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { resolveActiveMembership } from "@/server/auth";
import { getAlertLocale, getChannelSummary } from "@/server/messaging";
import { getInstitutionPolicy } from "@/server/policy";
import { institutionPolicySchema } from "@schoolos/core";
import { saveChannelAction, saveMessagingPolicyAction, setAlertLocaleAction, testChannelAction } from "./actions";

export const dynamic = "force-dynamic";

const PROVIDER_NAMES: Record<string, string> = { SMS_NET_BD: "sms.net.bd", BULKSMSBD: "BulkSMSBD" };

export default async function CommunicationsPage() {
  const actor = await resolveActiveMembership();
  await connectDb();
  const canConfigure = can(actor.role, "settings:write");
  const channel = canConfigure ? await getChannelSummary(actor.institutionId) : null;
  const locale = canConfigure ? await getAlertLocale(actor.institutionId) : "en";
  const policyDoc = canConfigure ? await getInstitutionPolicy(actor.institutionId) : null;
  const messaging = policyDoc ? institutionPolicySchema.shape.messaging.parse((policyDoc.policy as { messaging?: unknown }).messaging) : null;
  const showFake = process.env.NODE_ENV !== "production" || process.env.ALLOW_FAKE_SMS === "true";

  return (
    <>
      <PageHeading title="Communications" description="Notices and guardian alerts. Each school connects its own SMS provider." />
      <p className="flex flex-wrap gap-2"><Link className={buttonVariants({ variant: "primary" })} href="/admin/communications/notices">Send a notice</Link><Link className={buttonVariants({ variant: "secondary" })} href="/admin/communications/log">Delivery log</Link></p>
      {canConfigure ? (
        <Card className="mb-4" id="sms">
          <h2 className="m-0 text-base font-semibold">SMS provider</h2>
          <p className="m-0 text-sm text-fg-muted">
            {channel
              ? `Connected: ${PROVIDER_NAMES[channel.provider] ?? "Test provider"}${channel.keyHint ? ` · key ending ${channel.keyHint}` : ""}${channel.senderId ? ` · sender ${channel.senderId}` : ""}.`
              : "No provider yet. Create an account with a BTRC-listed provider, then paste its API key here."}
          </p>
          {channel?.lastTest ? (
            <Notice tone={channel.lastTest.ok ? "ok" : "error"}>Last test: {channel.lastTest.ok ? "passed" : "failed"}. {channel.lastTest.detail}</Notice>
          ) : null}
          <ActionForm action={saveChannelAction} submitLabel="Save channel">
            <label>Provider
              <Select name="provider" defaultValue={channel?.provider ?? "SMS_NET_BD"}>
                <option value="SMS_NET_BD">sms.net.bd</option>
                <option value="BULKSMSBD">BulkSMSBD (sender ID required)</option>
                {showFake ? <option value="FAKE">Test provider (sends nothing)</option> : null}
              </Select>
            </label>
            <label>Sender ID (approved masking name, optional)<Input name="senderId" defaultValue={channel?.senderId ?? ""} maxLength={20} autoComplete="off" /></label>
            <label>API key<Input name="apiKey" type="password" autoComplete="off" placeholder={channel?.keyHint ? "Leave blank to keep the saved key" : "Paste the key from your provider panel"} /></label>
            <Notice tone="hint">The key is encrypted before it is stored and is never shown again.</Notice>
          </ActionForm>
          <ActionForm action={setAlertLocaleAction} submitLabel="Save language">
            <label>Alert language
              <Select name="locale" defaultValue={locale}><option value="en">English</option><option value="bn">বাংলা (Bangla, up to 70 characters per SMS segment)</option></Select>
            </label>
          </ActionForm>
          {messaging && policyDoc ? (
            <ActionForm action={saveMessagingPolicyAction} submitLabel="Save limits and reminders">
              <input type="hidden" name="version" value={policyDoc.version} />
              <label>Most guardians one notice may SMS<Input name="maxRecipientsPerNotice" type="number" min={1} max={5000} defaultValue={messaging.maxRecipientsPerNotice} required /></label>
              <label className="flex items-center gap-2"><input type="checkbox" name="reminderEnabled" className="size-5" defaultChecked={messaging.feeReminder.enabled} /> Remind guardians by SMS before a fee is due</label>
              <label>Days before the due date (0 = on the day)<Input name="daysBefore" type="number" min={0} max={14} defaultValue={messaging.feeReminder.daysBefore} required /></label>
              <Notice tone="hint">One reminder per invoice, only to guardians who agreed to SMS, and only for unpaid invoices. Needs the SMS provider above.</Notice>
            </ActionForm>
          ) : null}
          {channel ? (
            <ActionForm action={testChannelAction} submitLabel="Send test SMS">
              <label>Your mobile number<Input name="phone" inputMode="tel" placeholder="01XXXXXXXXX" required /></label>
            </ActionForm>
          ) : null}
        </Card>
      ) : (
        <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">Ask the school owner or administrator to connect an SMS provider.</p></Card>
      )}
    </>
  );
}
