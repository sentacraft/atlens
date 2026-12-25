import { describe, expect, it } from "vitest";
import { MAX_SUPPORTER_NAME_LENGTH, supporterClaimSchema } from "../supporter-claim-contract";

describe("supporterClaimSchema", () => {
  it("accepts normal names, handles, initials, and CJK text", () => {
    for (const name of ["Sillycon", "K.", "Mr. Wang", "山风与胶片", "X-T5 / 35mm", "J.K.Rowling"]) {
      const parsed = supporterClaimSchema.safeParse({ name, source: "dialog", channel: "alipay" });
      expect(parsed.success, name).toBe(true);
    }
  });

  it("trims whitespace and collapses newlines", () => {
    const parsed = supporterClaimSchema.parse({ name: "  Alice\n\tBob  ", source: "about" });
    expect(parsed.name).toBe("Alice Bob");
  });

  it("rejects empty or whitespace-only names", () => {
    for (const name of ["", "   ", "\n\t"]) {
      const parsed = supporterClaimSchema.safeParse({ name, source: "dialog" });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0].message).toBe("empty_name");
      }
    }
  });

  it("enforces the character limit by Unicode code points", () => {
    const ok = "📷".repeat(MAX_SUPPORTER_NAME_LENGTH);
    const tooLong = "📷".repeat(MAX_SUPPORTER_NAME_LENGTH + 1);
    expect(supporterClaimSchema.safeParse({ name: ok, source: "dialog" }).success).toBe(true);
    const failed = supporterClaimSchema.safeParse({ name: tooLong, source: "dialog" });
    expect(failed.success).toBe(false);
    if (!failed.success) {
      expect(failed.error.issues[0].message).toBe("name_too_long");
    }
  });

  it.each([
    "https://spam.example",
    "http://spam.example/deal",
    "www.spam.com",
    "buy-cheap.com",
    "visit shop.cn now",
    "t.me/spamgroup",
    "check foo.xyz",
    "promo.co/abc",
  ])("rejects URL or domain spam: %s", (name) => {
    const parsed = supporterClaimSchema.safeParse({ name, source: "dialog" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toBe("name_contains_link");
    }
  });
});
