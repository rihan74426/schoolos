import "server-only";
import type { ClientSession } from "mongoose";
import { messagingChannelInputSchema, normalizeBdPhone } from "@schoolos/core";
import { AuditEvent, Institution, MessagingChannel, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { decryptSecret, encryptSecret } from "./messaging/crypto";
import { createProvider } from "./messaging/providers";
import type { SmsProvider } from "./messaging/providers";

type Fail = { ok: false; error: string };
const fakeAllowed = () => process.env.NODE_ENV !== "production" || process.env.ALLOW_FAKE_SMS === "true";

type ChannelDoc = {
  _id: unknown;
  provider: string;
  senderId?: string;
  keyHint?: string;
  active: boolean;
  credentialsEnc?: string;
  lastTest?: { at?: Date; ok?: boolean; detail?: string };
};

/** Display-safe view. Never includes credentials. */
export async function getChannelSummary(institutionId: unknown) {
  const channel = (await MessagingChannel.findOne({ institutionId, kind: "SMS" }).lean()) as ChannelDoc | null;
  if (!channel) return null;
  return {
    provider: channel.provider,
    senderId: channel.senderId ?? "",
    active: channel.active,
    keyHint: channel.keyHint ?? "",
    lastTest: channel.lastTest ? { at: channel.lastTest.at?.toISOString(), ok: channel.lastTest.ok, detail: channel.lastTest.detail } : null,
  };
}

export async function saveChannel(input: unknown, actor: Actor): Promise<{ ok: true } | Fail> {
  const parsed = messagingChannelInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid channel" };
  const { provider, senderId, apiKey } = parsed.data;
  if (provider === "FAKE" && !fakeAllowed()) return { ok: false, error: "The fake provider is for testing only" };

  const { institutionId } = actor;
  if (provider === "BULKSMSBD" && !senderId) return { ok: false, error: "BulkSMSBD needs your approved sender ID" };
  const existing = (await MessagingChannel.findOne({ institutionId, kind: "SMS" }).select("+credentialsEnc").lean()) as ChannelDoc | null;
  if (provider !== "FAKE" && !apiKey && !(existing?.credentialsEnc && existing.provider === provider)) {
    return { ok: false, error: "Enter the provider API key" };
  }

  let credentialsEnc: string | undefined;
  if (provider !== "FAKE" && apiKey) {
    try {
      credentialsEnc = encryptSecret(apiKey, String(institutionId));
    } catch (error) {
      // A missing or malformed server key is a setup problem, not a crash: say so (the message never contains the secret).
      console.error("saveChannel: cannot encrypt the key:", error instanceof Error ? error.message : error);
      return { ok: false, error: "The server cannot store the key yet: MESSAGING_ENCRYPTION_KEY is missing or invalid. Ask the person who runs the deployment to set it (32 random bytes, base64)." };
    }
  }
  const set: Record<string, unknown> = { provider, senderId, active: true, updatedByMembershipId: actor.membershipId };
  const unset: Record<string, 1> = {};
  if (provider === "FAKE") {
    Object.assign(set, { keyHint: "" });
    unset.credentialsEnc = 1;
  } else if (apiKey) {
    Object.assign(set, { credentialsEnc, keyHint: apiKey.slice(-4) });
  }
  // Switching provider invalidates any previous test result.
  if (!existing || existing.provider !== provider) unset.lastTest = 1;

  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    await MessagingChannel.updateOne(
      { institutionId, kind: "SMS" },
      { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), $setOnInsert: { institutionId, kind: "SMS" } },
      { upsert: true, runValidators: true, ...opts },
    );
    await AuditEvent.create(
      [{
        institutionId,
        actorMembershipId: actor.membershipId,
        action: "MESSAGING_CHANNEL_SAVED",
        entityType: "MessagingChannel",
        entityId: "SMS",
        // Never the key itself.
        metadata: { before: existing ? { provider: existing.provider, senderId: existing.senderId ?? "" } : null, after: { provider, senderId }, keyChanged: Boolean(apiKey) },
      }],
      opts,
    );
  });
  return { ok: true };
}

/** Internal: decrypted provider for sending. Null when no active, usable channel. */
export async function loadProvider(institutionId: unknown): Promise<SmsProvider | null> {
  const channel = (await MessagingChannel.findOne({ institutionId, kind: "SMS", active: true }).select("+credentialsEnc").lean()) as ChannelDoc | null;
  if (!channel) return null;
  if (channel.provider === "FAKE" && !fakeAllowed()) return null;
  let apiKey: string | undefined;
  if (channel.credentialsEnc) {
    try {
      apiKey = decryptSecret(channel.credentialsEnc, String(institutionId));
    } catch {
      return null; // wrong master key or tampered value: treat as not configured
    }
  }
  return createProvider(channel.provider, { apiKey, senderId: channel.senderId });
}

/** Balance check plus one SMS to the founder's own number. Records the outcome. */
export async function testChannel(toPhone: string, actor: Actor): Promise<{ ok: true; detail: string } | Fail> {
  const to = normalizeBdPhone(toPhone);
  if (!to) return { ok: false, error: "Enter a valid Bangladesh mobile number" };
  const provider = await loadProvider(actor.institutionId);
  if (!provider) {
    const saved = (await MessagingChannel.findOne({ institutionId: actor.institutionId, kind: "SMS" }).select("+credentialsEnc").lean()) as ChannelDoc | null;
    return { ok: false, error: saved?.credentialsEnc ? "The saved key cannot be read (the server encryption key is missing or was changed). Save the API key again." : "Save an SMS channel first" };
  }

  const balance = await provider.balance();
  const sent = balance.ok ? await provider.send({ to, text: "SchoolOS test message. Your SMS channel works." }) : null;
  const ok = Boolean(balance.ok && sent?.ok);
  const detail = !balance.ok ? `Balance check failed: ${balance.error}` : sent && !sent.ok ? `Send failed: ${sent.error}` : `Balance ${balance.balance}; test SMS sent`;

  await MessagingChannel.updateOne({ institutionId: actor.institutionId, kind: "SMS" }, { $set: { lastTest: { at: new Date(), ok, detail: detail.slice(0, 300) } } });
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action: "MESSAGING_CHANNEL_TESTED", entityType: "MessagingChannel", entityId: "SMS", metadata: { ok } }]);
  return ok ? { ok: true, detail } : { ok: false, error: detail };
}

/** Language of automatic alerts. Arabic has no template yet, so only English and Bangla are offered. */
export async function setAlertLocale(locale: string, actor: Actor): Promise<{ ok: true } | Fail> {
  if (locale !== "en" && locale !== "bn") return { ok: false, error: "Choose English or Bangla" };
  const school = (await Institution.findOne({ _id: actor.institutionId }).select("defaultLocale").lean()) as { defaultLocale?: string } | null;
  if (!school) return { ok: false, error: "School not found" };
  if (school.defaultLocale === locale) return { ok: true };
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    await Institution.updateOne({ _id: actor.institutionId }, { $set: { defaultLocale: locale } }, opts);
    await AuditEvent.create(
      [{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action: "ALERT_LOCALE_CHANGED", entityType: "Institution", entityId: String(actor.institutionId), metadata: { before: school.defaultLocale ?? "en", after: locale } }],
      opts,
    );
  });
  return { ok: true };
}

export async function getAlertLocale(institutionId: unknown) {
  const school = (await Institution.findOne({ _id: institutionId }).select("defaultLocale").lean()) as { defaultLocale?: string } | null;
  return school?.defaultLocale === "bn" ? "bn" : "en";
}
