import { describe, it, expect, afterAll } from "vitest";
import { join } from "node:path";
import { readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { formatSession } from "../src/formatter.js";
import { generateFilename, writeSessionFile, ensureDirectory } from "../src/file-manager.js";
import { DEFAULT_CONFIG } from "../src/types.js";
import type { MessageData, ChildSessionData } from "../src/types.js";

const OUTPUT_DIR = join(process.cwd(), "test-output");

afterAll(async () => {
  if (existsSync(OUTPUT_DIR)) {
    await rm(OUTPUT_DIR, { recursive: true, force: true });
  }
});

describe("integration: format → filename → write cycle", () => {
  it("formats session, generates filename, writes file, reads back valid Markdown", async () => {
    const sessionId = "ABC123DEF456GHI";
    const createdAt = new Date(2026, 6, 13, 14, 30, 0);
    const title = "Help me create a HTTP server";

    const messages: MessageData[] = [
      {
        id: "m1",
        role: "user",
        createdAt: createdAt.getTime(),
        parts: [{ type: "text", text: "Help me create a HTTP server" }],
      },
      {
        id: "m2",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [
          { type: "text", text: "Here is a simple HTTP server" },
          {
            type: "tool",
            tool: "Write",
            state: {
              status: "completed",
              input: { file_path: "/project/server.ts" },
              output: "File written successfully",
            },
          },
        ],
      },
    ];

    const content = formatSession(title, createdAt, sessionId, messages, []);
    expect(content).toContain("# 2026-07-13 14:30:00-Help me create a HTTP server");
    expect(content).toContain("#### 用户");
    expect(content).toContain("#### AI");
    expect(content).toContain("[tool]:Write");

    const filename = generateFilename(title, createdAt, DEFAULT_CONFIG, sessionId);
    expect(filename).toMatch(/^2026-07-13-14-30-00-abc123de-/);
    expect(filename.endsWith(".md")).toBe(true);

    await ensureDirectory(OUTPUT_DIR, DEFAULT_CONFIG);
    const filePath = join(OUTPUT_DIR, filename);
    const wrote = await writeSessionFile(filePath, content);
    expect(wrote).toBe(true);

    const readBack = await readFile(filePath, "utf-8");
    expect(readBack).toBe(content);
  });

  it("formats session with child sessions and writes to disk", async () => {
    const sessionId = "PARENT123456";
    const createdAt = new Date(2026, 6, 13, 10, 0, 0);
    const title = "Main session";

    const parentMessages: MessageData[] = [
      {
        id: "pm1",
        role: "user",
        createdAt: createdAt.getTime(),
        parts: [{ type: "text", text: "Start the project" }],
      },
    ];

    const childData: ChildSessionData[] = [
      {
        title: "Subagent task",
        createdAt: new Date(2026, 6, 13, 10, 5, 0),
        messages: [
          {
            id: "cm1",
            role: "user",
            createdAt: new Date(2026, 6, 13, 10, 5, 0).getTime(),
            parts: [{ type: "text", text: "Review the code" }],
          },
        ],
      },
    ];

    const content = formatSession(title, createdAt, sessionId, parentMessages, childData);
    expect(content).toContain("### 子会话");
    expect(content).toContain("Review the code");

    const filename = generateFilename(title, createdAt, DEFAULT_CONFIG, sessionId);
    await ensureDirectory(OUTPUT_DIR, DEFAULT_CONFIG);
    const filePath = join(OUTPUT_DIR, filename);
    await writeSessionFile(filePath, content);

    const readBack = await readFile(filePath, "utf-8");
    expect(readBack).toContain("### 子会话");
  });
});
