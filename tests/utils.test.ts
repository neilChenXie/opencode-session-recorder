import { describe, it, expect } from "vitest";
import { truncate, formatTimestamp, formatDateTime, fenceLength, computeShortSid } from "../src/utils.js";

describe("truncate", () => {
  it("returns original text if under max length", () => {
    expect(truncate("hello", 500)).toBe("hello");
  });

  it("truncates text over max length and adds ellipsis", () => {
    const longText = "a".repeat(600);
    const result = truncate(longText, 500);
    expect(result.length).toBe(503);
    expect(result.endsWith("...")).toBe(true);
  });

  it("uses default max length of 500", () => {
    const longText = "a".repeat(600);
    const result = truncate(longText);
    expect(result.length).toBe(503);
  });
});

describe("formatTimestamp", () => {
  it("formats Date to HH:MM:SS", () => {
    const date = new Date(2026, 6, 13, 14, 30, 0);
    expect(formatTimestamp(date)).toBe("14:30:00");
  });

  it("pads single digits", () => {
    const date = new Date(2026, 6, 13, 9, 5, 3);
    expect(formatTimestamp(date)).toBe("09:05:03");
  });
});

describe("formatDateTime", () => {
  it("formats Date to YYYY-MM-DD HH:MM:SS", () => {
    const date = new Date(2026, 6, 13, 14, 30, 0);
    expect(formatDateTime(date)).toBe("2026-07-13 14:30:00");
  });
});

describe("fenceLength", () => {
  it("returns 3 for content with no backtick sequences", () => {
    expect(fenceLength("simple text")).toBe(3);
  });

  it("returns 4 when content contains triple backticks", () => {
    expect(fenceLength("```\ncode\n```")).toBe(4);
  });

  it("returns max+1 for longest backtick run", () => {
    expect(fenceLength("````\ncode\n````")).toBe(5);
  });

  it("returns 3 for content with only single/double backticks", () => {
    expect(fenceLength("`code` and ``more``")).toBe(3);
  });
});

describe("computeShortSid", () => {
  it("returns first 8 chars of session ID lowercase", () => {
    expect(computeShortSid("ABC123DEF456GHI")).toBe("abc123de");
  });

  it("returns full ID if shorter than 8 chars", () => {
    expect(computeShortSid("abc")).toBe("abc");
  });
});
