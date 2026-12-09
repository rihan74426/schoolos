import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { checkToken, issueToken } from "@/server/public-admission";

const T0 = 1_800_000_000_000;
beforeEach(() => { vi.stubEnv("PUBLIC_FORM_SECRET", "test-secret"); });

describe("public form token", () => {
  it("accepts a token 3 s to 2 h old for the same school", () => {
    const t = issueToken("school1", T0);
    expect(checkToken("school1", t, T0 + 3_000)).toBe(true);
    expect(checkToken("school1", t, T0 + 2 * 3600_000)).toBe(true);
  });
  it("rejects too fast, too old, other school, tampered, malformed, no secret", () => {
    const t = issueToken("school1", T0);
    expect(checkToken("school1", t, T0 + 500)).toBe(false);
    expect(checkToken("school1", t, T0 + 2 * 3600_000 + 1)).toBe(false);
    expect(checkToken("school2", t, T0 + 5_000)).toBe(false);
    expect(checkToken("school1", `${T0 - 1}.${t.split(".")[1]}`, T0 + 5_000)).toBe(false);
    expect(checkToken("school1", "abc", T0 + 5_000)).toBe(false);
    expect(checkToken("school1", "", T0 + 5_000)).toBe(false);
    vi.stubEnv("PUBLIC_FORM_SECRET", "");
    expect(checkToken("school1", t, T0 + 5_000)).toBe(false);
  });
});
