import { describe, expect, it } from "vitest";
import { createFakeProvider, createSmsNetBdProvider, failureOf } from "@/server/messaging/providers";

const err = (code?: string, name = "TypeError") => Object.assign(new TypeError("fetch failed"), { name, ...(code ? { cause: { code } } : {}) });

describe("which send failures are safe to retry", () => {
  it("retries only when nothing could have reached the provider", () => {
    for (const code of ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]) expect(failureOf(err(code))).toMatchObject({ ok: false, retryable: true });
    for (const code of ["ECONNRESET", "UND_ERR_SOCKET", "UND_ERR_BODY_TIMEOUT", ""]) expect(failureOf(err(code))).toMatchObject({ ok: false, retryable: false, uncertain: true });
    expect(failureOf(Object.assign(new Error("timeout"), { name: "TimeoutError" }))).toMatchObject({ uncertain: true, retryable: false });
  });

  it("sms.net.bd: a timeout is uncertain, an unreadable 200 is uncertain, a 5xx or bad key is not", async () => {
    const run = (f: () => Promise<Response>) => createSmsNetBdProvider({ apiKey: "k" }, f as never).send({ to: "+8801711111111", text: "x" });
    expect(await run(async () => { throw Object.assign(new Error("aborted"), { name: "TimeoutError" }); })).toMatchObject({ ok: false, uncertain: true });
    expect(await run(async () => new Response("<html>", { status: 200 }))).toMatchObject({ ok: false, uncertain: true, retryable: false });
    const five = await run(async () => new Response("", { status: 502 }));
    expect(five).toMatchObject({ ok: false, retryable: true });
    expect((five as { uncertain?: boolean }).uncertain).toBeUndefined();
    expect(await run(async () => new Response(JSON.stringify({ error: 401, msg: "bad key" }), { status: 401 }))).toMatchObject({ ok: false, retryable: false });
    expect(await run(async () => new Response(JSON.stringify({ error: 0, data: { request_id: 77 } }), { status: 200 }))).toEqual({ ok: true, providerId: "77" });
  });

  it("the key never appears in an error", async () => {
    const r = await createSmsNetBdProvider({ apiKey: "SECRET-KEY-1" }, (async () => { throw err("ECONNRESET"); }) as never).send({ to: "+8801711111111", text: "x" });
    expect(JSON.stringify(r)).not.toContain("SECRET-KEY-1");
  });

  it("the fake provider has an uncertain number", async () => {
    expect(await createFakeProvider().send({ to: "+8801700000888", text: "x" })).toMatchObject({ ok: false, uncertain: true });
  });
});
