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
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { saveChannelAction, saveMessagingPolicyAction, setAlertLocaleAction, testChannelAction } from "./actions";

export const dynamic = "force-dynamic";

const PROVIDER_NAMES: Record<string, string> = { SMS_NET_BD: "sms.net.bd", BULKSMSBD: "BulkSMSBD" };

export default async function CommunicationsPage() {
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  const canConfigure = can(actor.role, "settings:write");
  const channel = canConfigure ? await getChannelSummary(actor.institutionId) : null;
  const locale = canConfigure ? await getAlertLocale(actor.institutionId) : "en";
  const policyDoc = canConfigure ? await getInstitutionPolicy(actor.institutionId) : null;
  const messaging = policyDoc ? institutionPolicySchema.shape.messaging.parse((policyDoc.policy as { messaging?: unknown }).messaging) : null;
  const showFake = process.env.NODE_ENV !== "production" || process.env.ALLOW_FAKE_SMS === "true";

  return (
    <>
      <PageHeading title={t("cmTitle")} description={t("cmDesc")} />
      <p className="flex flex-wrap gap-2"><Link className={buttonVariants({ variant: "primary" })} href="/admin/communications/notices">{t("cmSendNotice")}</Link><Link className={buttonVariants({ variant: "secondary" })} href="/admin/communications/log">{t("cmLog")}</Link></p>
      {canConfigure ? (
        <Card className="mb-4" id="sms">
          <h2 className="m-0 text-base font-semibold">{t("cmSmsProvider")}</h2>
          <p className="m-0 text-sm text-fg-muted">
            {channel
              ? t("cmConnected", { name: PROVIDER_NAMES[channel.provider] ?? t("cmTestProvider"), key: channel.keyHint ? t("cmKeyEnding", { hint: channel.keyHint }) : "", sender: channel.senderId ? t("cmSender", { id: channel.senderId }) : "" })
              : t("cmNoProvider")}
          </p>
          {channel?.lastTest ? (
            <Notice tone={channel.lastTest.ok ? "ok" : "error"}>{t("cmLastTest", { result: channel.lastTest.ok ? t("cmPassed") : t("cmFailed"), detail: channel.lastTest.detail ?? "" })}</Notice>
          ) : null}
          <ActionForm action={saveChannelAction} submitLabel={t("cmSaveChannel")}>
            <label>{t("cmProvider")}
              <Select name="provider" defaultValue={channel?.provider ?? "SMS_NET_BD"}>
                <option value="SMS_NET_BD">sms.net.bd</option>
                <option value="BULKSMSBD">{t("cmBulkOpt")}</option>
                {showFake ? <option value="FAKE">{t("cmFakeOpt")}</option> : null}
              </Select>
            </label>
            <label>{t("cmSenderId")}<Input name="senderId" defaultValue={channel?.senderId ?? ""} maxLength={20} autoComplete="off" /></label>
            <label>{t("cmApiKey")}<Input name="apiKey" type="password" autoComplete="off" placeholder={channel?.keyHint ? t("cmKeyKeep") : t("cmKeyPaste")} /></label>
            <Notice tone="hint">{t("cmKeyHint")}</Notice>
          </ActionForm>
          <ActionForm action={setAlertLocaleAction} submitLabel={t("cmSaveLang")}>
            <label>{t("cmAlertLang")}
              <Select name="locale" defaultValue={locale}><option value="en">{t("cmLangEn")}</option><option value="bn">{t("cmLangBn")}</option></Select>
            </label>
          </ActionForm>
          {messaging && policyDoc ? (
            <ActionForm action={saveMessagingPolicyAction} submitLabel={t("cmSaveLimits")}>
              <input type="hidden" name="version" value={policyDoc.version} />
              <label>{t("cmMaxRecipients")}<Input name="maxRecipientsPerNotice" type="number" min={1} max={5000} defaultValue={messaging.maxRecipientsPerNotice} required /></label>
              <label className="flex items-center gap-2"><input type="checkbox" name="reminderEnabled" className="size-5" defaultChecked={messaging.feeReminder.enabled} /> {t("cmRemindCheck")}</label>
              <label>{t("cmDaysBefore")}<Input name="daysBefore" type="number" min={0} max={14} defaultValue={messaging.feeReminder.daysBefore} required /></label>
              <Notice tone="hint">{t("cmReminderHint")}</Notice>
            </ActionForm>
          ) : null}
          {channel ? (
            <ActionForm action={testChannelAction} submitLabel={t("cmSendTest")}>
              <label>{t("cmYourMobile")}<Input name="phone" inputMode="tel" placeholder="01XXXXXXXXX" required /></label>
            </ActionForm>
          ) : null}
        </Card>
      ) : (
        <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("cmAskOwner")}</p></Card>
      )}
    </>
  );
}
