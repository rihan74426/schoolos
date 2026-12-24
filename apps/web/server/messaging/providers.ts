import "server-only";

/** `uncertain`: the provider may have accepted the message but we did not see the answer, so a retry could send it twice. */
export type SendResult = { ok: true; providerId: string } | { ok: false; error: string; retryable: boolean; uncertain?: boolean };
export type DeliveryState = "PENDING" | "DELIVERED" | "FAILED" | "UNKNOWN";
export type StatusResult = { ok: true; state: DeliveryState } | { ok: false; error: string };
export type BalanceResult = { ok: true; balance: string } | { ok: false; error: string };

export interface SmsProvider {
  send(input: { to: string; text: string }): Promise<SendResult>;
  status(providerId: string): Promise<StatusResult>;
  balance(): Promise<BalanceResult>;
}

type Fetch = typeof fetch;

// Errors that happen before any byte reaches the provider: nothing was sent, so a retry is safe.
const NOT_SENT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]);

/** A thrown fetch error. Only a failure to connect is safely retryable; a timeout or reset may have come after the provider accepted. */
export function failureOf(error: unknown, name = "sms.net.bd"): SendResult {
  const code = String((error as { cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code ?? "");
  const text = `${name} unreachable: ${(error as Error)?.message ?? "network error"}`;
  return NOT_SENT.has(code) ? { ok: false, error: text, retryable: true } : { ok: false, error: text, retryable: false, uncertain: true };
}
const TIMEOUT_MS = 10_000;

/** Test double. Numbers ending 000 fail permanently, 999 fail retryably, 888 time out with an unknown outcome; everything else succeeds. */
export function createFakeProvider(): SmsProvider {
  return {
    async send({ to }) {
      if (to.endsWith("000")) return { ok: false, error: "Fake: invalid number", retryable: false };
      if (to.endsWith("888")) return { ok: false, error: "Fake: timed out after sending", retryable: false, uncertain: true };
      if (to.endsWith("999")) return { ok: false, error: "Fake: temporary failure", retryable: true };
      return { ok: true, providerId: `fake-${Math.random().toString(36).slice(2, 10)}` };
    },
    async status() {
      return { ok: true, state: "DELIVERED" };
    },
    async balance() {
      return { ok: true, balance: "unlimited (fake)" };
    },
  };
}

// Non-retryable sms.net.bd codes (see https://sms.bd/api): bad request/auth range and send errors
// such as 413 invalid sender id, 417 insufficient balance.
const SMS_NET_BD_BASE = "https://api.sms.net.bd";

function mapState(raw: unknown): DeliveryState {
  const value = String(raw ?? "");
  if (/deliver/i.test(value)) return "DELIVERED";
  if (/fail|reject|undeliver|expire|invalid/i.test(value)) return "FAILED";
  if (/pend|queue|sent|submit|process/i.test(value)) return "PENDING";
  return "UNKNOWN";
}

export function createSmsNetBdProvider(creds: { apiKey: string; senderId?: string }, fetchImpl: Fetch = fetch): SmsProvider {
  async function call(path: string, body: Record<string, unknown>) {
    // Key goes in the POST body, never in a URL (URLs end up in logs).
    const res = await fetchImpl(`${SMS_NET_BD_BASE}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ api_key: creds.apiKey, ...body }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => null)) as { error?: number; msg?: string; data?: Record<string, unknown> } | null;
    return { status: res.status, json };
  }

  return {
    async send({ to, text }) {
      try {
        const { status, json } = await call("/sendsms", {
          msg: text,
          to: to.replace(/^\+/, ""),
          ...(creds.senderId ? { sender_id: creds.senderId } : {}),
        });
        if (json && json.error === 0) {
          const id = json.data?.request_id;
          return id != null ? { ok: true, providerId: String(id) } : { ok: false, error: "Provider accepted the request but returned no id", retryable: false };
        }
        // A 200 we could not read: the provider may have accepted it.
        if (json == null && status >= 200 && status < 300) return { ok: false, error: "sms.net.bd answered but the reply was unreadable", retryable: false, uncertain: true };
        const code = json?.error ?? status;
        // 5xx / unknown shapes may succeed on retry; auth, sender and balance errors will not.
        const retryable = status >= 500 || (json == null && status !== 400);
        return { ok: false, error: `sms.net.bd ${code}: ${json?.msg ?? "request failed"}`, retryable };
      } catch (error) {
        return failureOf(error);
      }
    },
    async status(providerId) {
      try {
        const { json } = await call(`/report/request/${encodeURIComponent(providerId)}/`, {});
        if (!json || json.error !== 0) return { ok: false, error: json?.msg ?? "Status lookup failed" };
        const data = json.data ?? {};
        const recipients = Array.isArray(data.recipients) ? (data.recipients as Array<{ status?: unknown }>) : [];
        return { ok: true, state: mapState(recipients[0]?.status ?? data.request_status) };
      } catch (error) {
        return { ok: false, error: (error as Error).message };
      }
    },
    async balance() {
      try {
        const { json } = await call("/user/balance/", {});
        if (!json || json.error !== 0) return { ok: false, error: json?.msg ?? "Balance lookup failed" };
        return { ok: true, balance: String(json.data?.balance ?? "unknown") };
      } catch (error) {
        return { ok: false, error: (error as Error).message };
      }
    },
  };
}

// bulksmsbd.net answers with `response_code`; 202 is the only success. Only 1005 (their internal error) can succeed on retry.
const BULKSMSBD_BASE = "https://bulksmsbd.net/api";
const BULKSMSBD_CODES: Record<number, string> = {
  1001: "Invalid number", 1002: "Sender ID not correct or disabled", 1003: "A required field is missing", 1005: "Provider internal error",
  1006: "Balance validity not available", 1007: "Insufficient balance", 1011: "User not found", 1012: "Masking SMS must be sent in Bengali",
  1013: "Sender ID has no gateway for this API key", 1014: "Sender type not found for this API key", 1015: "Sender ID has no valid gateway",
  1016: "No active price for this sender ID", 1017: "No price for this sender ID", 1018: "Account owner is disabled", 1019: "Price for this account is disabled",
  1020: "Parent account not found", 1021: "Parent active price not found", 1031: "Account not verified, contact the provider", 1032: "IP not whitelisted by the provider",
};

export function createBulkSmsBdProvider(creds: { apiKey: string; senderId?: string }, fetchImpl: Fetch = fetch): SmsProvider {
  // The key travels in the POST body, never in a URL (URLs end up in logs).
  async function call(path: string, body: Record<string, unknown>) {
    const res = await fetchImpl(`${BULKSMSBD_BASE}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ api_key: creds.apiKey, ...body }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => null)) as { response_code?: number | string; success_message?: string; error_message?: string; message_id?: string | number; balance?: unknown; data?: { balance?: unknown } } | null;
    return { status: res.status, json };
  }
  const codeOf = (json: { response_code?: number | string } | null) => (json?.response_code == null ? null : Number(json.response_code));

  return {
    async send({ to, text }) {
      try {
        if (!creds.senderId) return { ok: false, error: "BulkSMSBD needs an approved sender ID", retryable: false };
        const { status, json } = await call("/smsapi", { senderid: creds.senderId, number: to.replace(/^\+/, ""), message: text });
        const code = codeOf(json);
        if (code === 202) return { ok: true, providerId: String(json?.message_id ?? `bulksmsbd-${Date.now()}`) };
        // A 2xx we could not read: the provider may have accepted it.
        if (json == null && status >= 200 && status < 300) return { ok: false, error: "bulksmsbd.net answered but the reply was unreadable", retryable: false, uncertain: true };
        const known = code != null ? BULKSMSBD_CODES[code] : undefined;
        return { ok: false, error: `bulksmsbd.net ${code ?? status}: ${known ?? json?.error_message ?? "request failed"}`, retryable: code === 1005 || status >= 500 };
      } catch (error) {
        return failureOf(error, "bulksmsbd.net");
      }
    },
    // The API offers no delivery report, so jobs stay SENT.
    async status() {
      return { ok: false, error: "bulksmsbd.net has no delivery report API" };
    },
    async balance() {
      try {
        const { json } = await call("/getBalanceApi", {});
        const code = codeOf(json);
        if (!json) return { ok: false, error: "Balance lookup failed" };
        if (code != null && code !== 202) return { ok: false, error: BULKSMSBD_CODES[code] ?? json.error_message ?? `Balance lookup failed (${code})` };
        return { ok: true, balance: String(json.balance ?? json.data?.balance ?? "unknown") };
      } catch (error) {
        return { ok: false, error: (error as Error).message };
      }
    },
  };
}

export function createProvider(provider: string, creds: { apiKey?: string; senderId?: string }, fetchImpl?: Fetch): SmsProvider | null {
  if (provider === "FAKE") return createFakeProvider();
  if (provider === "SMS_NET_BD" && creds.apiKey) return createSmsNetBdProvider({ apiKey: creds.apiKey, senderId: creds.senderId }, fetchImpl);
  if (provider === "BULKSMSBD" && creds.apiKey) return createBulkSmsBdProvider({ apiKey: creds.apiKey, senderId: creds.senderId }, fetchImpl);
  return null;
}
