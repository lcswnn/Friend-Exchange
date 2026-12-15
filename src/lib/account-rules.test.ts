import { describe, expect, it } from "vitest";
import { daysUntilTickerChange, cleanTicker, codeSchema, emailSchema, nameSchema, passwordSchema, tickerSchema } from "./account-rules";

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => schema.safeParse(v).success;

describe("email", () => {
  it("trims and lowercases", () => expect(emailSchema.parse("  Jake@Example.COM ")).toBe("jake@example.com"));
  it.each(["", "jake", "jake@", "@x.com", null])("rejects %j", (v) => expect(ok(emailSchema, v)).toBe(false));
});

describe("password", () => {
  it("needs 8 characters and no symbols", () => {
    expect(ok(passwordSchema, "1234567")).toBe(false);
    expect(ok(passwordSchema, "12345678")).toBe(true);
  });
  it("keeps spaces exactly as typed", () => expect(passwordSchema.parse(" pass word ")).toBe(" pass word "));
  it("stops at 72 bytes, where the hash would silently cut it off", () => {
    expect(ok(passwordSchema, "a".repeat(72))).toBe(true);
    expect(ok(passwordSchema, "a".repeat(73))).toBe(false);
    expect(ok(passwordSchema, "é".repeat(37))).toBe(false);
  });
});

describe("code", () => {
  it.each(["123456", " 123 456 ", "123-456"])("accepts %j", (v) => expect(codeSchema.parse(v)).toBe("123456"));
  it.each(["12345", "1234567", "abcdef", ""])("rejects %j", (v) => expect(ok(codeSchema, v)).toBe(false));
});

describe("name", () => {
  it("trims and collapses spaces", () => expect(nameSchema.parse("  Jake   B ")).toBe("Jake B"));
  it("allows 1 to 30 characters", () => {
    expect(ok(nameSchema, "J")).toBe(true);
    expect(ok(nameSchema, "x".repeat(30))).toBe(true);
    expect(ok(nameSchema, "x".repeat(31))).toBe(false);
    expect(ok(nameSchema, "   ")).toBe(false);
  });
  it("counts an emoji as the database does, not as two", () => expect(ok(nameSchema, "🦊".repeat(30))).toBe(true));
});

describe("ticker", () => {
  it.each(["jake", "$JAKE", " $jake "])("accepts %j", (v) => expect(tickerSchema.parse(v)).toBe("JAKE"));
  it.each(["J", "JAKEYY", "JA1", "JA KE", "", "ÉCLAT"])("rejects %j", (v) => expect(ok(tickerSchema, v)).toBe(false));
  it("cleans live typing", () => {
    expect(cleanTicker("$ja-k3e!")).toBe("JAKE");
    expect(cleanTicker("jakeyyy")).toBe("JAKEY");
  });
});

describe("daysUntilTickerChange", () => {
  const now = Date.parse("2026-12-31T12:00:00Z");
  it.each([
    [null, 0],
    ["2026-12-31T12:00:00Z", 30],
    ["2026-12-31T11:00:00Z", 30],
    ["2026-12-01T13:00:00Z", 1],
    ["2026-12-01T12:00:00Z", 0],
    ["2026-01-01T00:00:00Z", 0],
  ])("changed at %s leaves %i days", (changedAt, days) => expect(daysUntilTickerChange(changedAt, now)).toBe(days));
});
