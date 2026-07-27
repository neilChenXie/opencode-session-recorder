import { describe, it, expect, vi, beforeEach } from "vitest";
import { join } from "node:path";
import { DEFAULT_CONFIG } from "../src/types.js";
import type { PluginConfig } from "../src/types.js";

vi.mock("node:fs", () => ({
  readdirSync: vi.fn(),
  existsSync: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn(),
  writeFile: vi.fn(),
  rename: vi.fn(),
  unlink: vi.fn(),
}));

import { readdirSync, existsSync } from "node:fs";
import { mkdir, writeFile, rename, unlink } from "node:fs/promises";
import {
  generateFilename,
  sanitizeTopic,
  formatDateForFilename,
  findExistingFileByShortSid,
  ensureDirectory,
  writeSessionFile,
  isBase64ImageUrl,
  extractBase64Data,
  saveImageFromBase64,
} from "../src/file-manager.js";

const mockConfig: PluginConfig = { ...DEFAULT_CONFIG };

describe("generateFilename", () => {
  it("includes shortsid in filename", () => {
    const date = new Date(2026, 6, 13, 14, 30, 0);
    const result = generateFilename("test-topic", date, mockConfig, "ABC123DEF456");
    expect(result).toBe("2026-07-13-14-30-00-abc123de-test-topic.md");
  });

  it("uses shortsid for shorter session IDs", () => {
    const date = new Date(2026, 6, 13, 14, 30, 0);
    const result = generateFilename("topic", date, mockConfig, "xyz");
    expect(result).toBe("2026-07-13-14-30-00-xyz-topic.md");
  });

  it("sanitizes topic in filename", () => {
    const date = new Date(2026, 6, 13, 14, 30, 0);
    const result = generateFilename("my/special:topic", date, mockConfig, "ABC123DEF456");
    expect(result).toBe("2026-07-13-14-30-00-abc123de-my-special-topic.md");
  });

  it("uses untitled for empty topic", () => {
    const date = new Date(2026, 6, 13, 14, 30, 0);
    const result = generateFilename("", date, mockConfig, "ABC123DEF456");
    expect(result).toBe("2026-07-13-14-30-00-abc123de-untitled.md");
  });

  it("respects maxTopicLength", () => {
    const date = new Date(2026, 6, 13, 14, 30, 0);
    const longTopic = "a".repeat(50);
    const result = generateFilename(longTopic, date, mockConfig, "ABC123DEF456");
    expect(result).toContain("abc123de");
    const topicPart = result.split("abc123de-")[1].replace(".md", "");
    expect(topicPart.length).toBeLessThanOrEqual(mockConfig.maxTopicLength);
  });
});

describe("formatDateForFilename", () => {
  it("formats date as YYYY-MM-DD-HH-MM-SS with dashes", () => {
    const date = new Date(2026, 6, 13, 14, 30, 5);
    expect(formatDateForFilename(date)).toBe("2026-07-13-14-30-05");
  });

  it("pads single digit months, days, hours, minutes, seconds", () => {
    const date = new Date(2026, 0, 5, 9, 3, 7);
    expect(formatDateForFilename(date)).toBe("2026-01-05-09-03-07");
  });
});

describe("sanitizeTopic", () => {
  it("replaces invalid filename chars with hyphens", () => {
    expect(sanitizeTopic("my/file:path", 30)).toBe("my-file-path");
  });

  it("replaces whitespace with hyphens", () => {
    expect(sanitizeTopic("hello world", 30)).toBe("hello-world");
  });

  it("collapses multiple hyphens", () => {
    expect(sanitizeTopic("a---b", 30)).toBe("a-b");
  });

  it("trims leading and trailing hyphens", () => {
    expect(sanitizeTopic("--hello--", 30)).toBe("hello");
  });

  it("truncates to maxLength and trims trailing hyphens", () => {
    expect(sanitizeTopic("abcdefghijk", 5)).toBe("abcde");
  });

  it("returns untitled for empty result", () => {
    expect(sanitizeTopic("///", 30)).toBe("untitled");
  });
});

describe("findExistingFileByShortSid", () => {
  beforeEach(() => {
    vi.mocked(readdirSync).mockReset();
    vi.mocked(existsSync).mockReset();
  });

  it("finds file matching shortsid pattern", () => {
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockReturnValue([
      "2026-07-13-14-30-00-abc123de-topic.md",
      "2026-07-13-15-00-00-other1234-other.md",
    ] as any);
    const result = findExistingFileByShortSid("/output", "abc123de");
    expect(result).toBe(join("/output", "2026-07-13-14-30-00-abc123de-topic.md"));
  });

  it("returns null when no file matches shortsid", () => {
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockReturnValue([
      "2026-07-13-15-00-00-other1234-other.md",
    ] as any);
    const result = findExistingFileByShortSid("/output", "abc123de");
    expect(result).toBeNull();
  });

  it("returns null when directory does not exist", () => {
    vi.mocked(existsSync).mockReturnValue(false);
    const result = findExistingFileByShortSid("/nonexistent", "abc123de");
    expect(result).toBeNull();
  });

  it("returns null when readdirSync throws", () => {
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockImplementation(() => {
      throw new Error("ENOENT");
    });
    const result = findExistingFileByShortSid("/output", "abc123de");
    expect(result).toBeNull();
  });

  it("matches shortsid in the correct position", () => {
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockReturnValue([
      "2026-07-13-14-30-00-abc123de-my-topic.md",
    ] as any);
    const result = findExistingFileByShortSid("/output", "abc123de");
    expect(result).toBe(join("/output", "2026-07-13-14-30-00-abc123de-my-topic.md"));
  });
});

describe("ensureDirectory", () => {
  beforeEach(() => {
    vi.mocked(mkdir).mockResolvedValue(undefined as any);
  });

  it("creates directory from baseDir and config.saveDirectory", async () => {
    const result = await ensureDirectory("/project", mockConfig);
    expect(result).toBe(join("/project", DEFAULT_CONFIG.saveDirectory));
    expect(mkdir).toHaveBeenCalledWith(join("/project", DEFAULT_CONFIG.saveDirectory), { recursive: true });
  });
});

describe("writeSessionFile", () => {
  beforeEach(() => {
    vi.mocked(mkdir).mockResolvedValue(undefined as any);
    vi.mocked(writeFile).mockResolvedValue(undefined as any);
    vi.mocked(rename).mockResolvedValue(undefined as any);
    vi.mocked(unlink).mockResolvedValue(undefined as any);
  });

  it("writes file using temp file and rename", async () => {
    const result = await writeSessionFile("/output/file.md", "content");
    expect(result).toBe(true);
    expect(writeFile).toHaveBeenCalledWith("/output/file.md.tmp", "content", "utf-8");
    expect(rename).toHaveBeenCalledWith("/output/file.md.tmp", "/output/file.md");
  });

  it("returns false on write failure and cleans up temp", async () => {
    vi.mocked(writeFile).mockRejectedValue(new Error("write failed"));
    const result = await writeSessionFile("/output/file.md", "content");
    expect(result).toBe(false);
    expect(unlink).toHaveBeenCalledWith("/output/file.md.tmp");
  });
});

describe("isBase64ImageUrl", () => {
  it("matches data:image URL", () => {
    expect(isBase64ImageUrl("data:image/png;base64,abc")).toBe(true);
  });

  it("rejects regular URL", () => {
    expect(isBase64ImageUrl("https://example.com/img.png")).toBe(false);
  });
});

describe("extractBase64Data", () => {
  it("extracts format and data from base64 URL", () => {
    const result = extractBase64Data("data:image/png;base64,abc123");
    expect(result).toEqual({ format: "png", data: "abc123" });
  });

  it("returns null for non-base64 URL", () => {
    expect(extractBase64Data("https://example.com/img.png")).toBeNull();
  });
});

describe("saveImageFromBase64", () => {
  beforeEach(() => {
    vi.mocked(mkdir).mockResolvedValue(undefined as any);
    vi.mocked(writeFile).mockResolvedValue(undefined as any);
  });

  it("saves image and returns relative path", async () => {
    const date = new Date(2026, 6, 13, 14, 30, 0);
    const result = await saveImageFromBase64(
      "data:image/png;base64,abc123",
      "/output/2026-07-13-14-30-00-abc123de-topic.md",
      "topic",
      date,
      0
    );
    expect(result).toContain("images/");
    expect(result).toContain(".png");
  });
});
