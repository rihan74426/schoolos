import { describe, expect, it } from "vitest";
import { landingCopy } from "@/lib/landing-copy";

describe("landing copy", () => {
  it("has the sign-in and open-app labels in every language", () => {
    for (const [lang, t] of Object.entries(landingCopy)) {
      expect(t.signIn, lang).toBeTruthy();
      expect(t.openApp, lang).toBeTruthy();
    }
  });
});
