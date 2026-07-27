import { describe, it, expect } from "vitest";
import {
  formatSession,
  formatLogEntries,
  summarizeToolInput,
  extractTopicFromMessage,
} from "../src/formatter.js";
import type { MessageData, ChildSessionData } from "../src/types.js";

describe("formatSession", () => {
  it("produces full Markdown document with header, basic info, and conversation", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "user",
        createdAt: new Date(2026, 6, 13, 14, 30, 0).getTime(),
        parts: [{ type: "text", text: "Help me create a HTTP server" }],
      },
    ];
    const result = formatSession(
      "Help me create a HTTP server",
      new Date(2026, 6, 13, 14, 30, 0),
      "abc123def",
      messages,
      []
    );

    expect(result).toContain("# 2026-07-13 14:30:00-Help me create a HTTP server");
    expect(result).toContain("## 基本信息");
    expect(result).toContain("* session id：abc123def");
    expect(result).toContain("* created：2026-07-13 14:30:00");
    expect(result).toContain("### 对话记录");
    expect(result).toContain("#### 用户");
    expect(result).toContain("14:30:00 Help me create a HTTP server");
    expect(result).toContain("------------------");
  });

  it("includes child sessions under 子会话 heading", () => {
    const parentMessages: MessageData[] = [
      {
        id: "m1",
        role: "user",
        createdAt: new Date(2026, 6, 13, 14, 30, 0).getTime(),
        parts: [{ type: "text", text: "Hello" }],
      },
    ];
    const childData: ChildSessionData[] = [
      {
        title: "Subagent task",
        createdAt: new Date(2026, 6, 13, 14, 35, 0),
        messages: [
          {
            id: "cm1",
            role: "user",
            createdAt: new Date(2026, 6, 13, 14, 35, 0).getTime(),
            parts: [{ type: "text", text: "Review the code" }],
          },
          {
            id: "cm2",
            role: "assistant",
            createdAt: new Date(2026, 6, 13, 14, 36, 0).getTime(),
            parts: [{ type: "text", text: "The code looks good" }],
          },
        ],
      },
    ];
    const result = formatSession(
      "Hello",
      new Date(2026, 6, 13, 14, 30, 0),
      "abc123def",
      parentMessages,
      childData
    );

    expect(result).toContain("### 子会话");
  });

  it("omits 子会话 section when no child sessions", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "user",
        createdAt: new Date(2026, 6, 13, 14, 30, 0).getTime(),
        parts: [{ type: "text", text: "Hello" }],
      },
    ];
    const result = formatSession("Hello", new Date(2026, 6, 13, 14, 30, 0), "abc123def", messages, []);
    expect(result).not.toContain("### 子会话");
  });
});

describe("formatLogEntries", () => {
  it("formats user text message", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "user",
        createdAt: new Date(2026, 6, 13, 14, 30, 0).getTime(),
        parts: [{ type: "text", text: "Hello world" }],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).toContain("#### 用户");
    expect(result).toContain("14:30:00 Hello world");
    expect(result).toContain("------------------");
  });

  it("formats AI text with [答复] label", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [{ type: "text", text: "I can help" }],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).toContain("#### AI");
    expect(result).toContain("14:31:00 [答复]");
    expect(result).toContain("I can help");
  });

  it("formats tool call with [tool]:ToolName label", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [
          {
            type: "tool",
            tool: "Read",
            state: {
              status: "completed",
              input: { file_path: "/project/server.ts" },
              output: "file contents here",
            },
          },
        ],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).toContain("#### AI");
    expect(result).toContain("14:31:00 [tool]:Read");
    expect(result).toContain("file: /project/server.ts");
    expect(result).toContain("file contents here");
  });

  it("skips reasoning parts", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [
          { type: "reasoning", text: "internal thinking" },
          { type: "text", text: "visible response" },
        ],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).not.toContain("internal thinking");
    expect(result).toContain("visible response");
  });

  it("emits role heading only when role changes", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "user",
        createdAt: new Date(2026, 6, 13, 14, 30, 0).getTime(),
        parts: [{ type: "text", text: "Question 1" }],
      },
      {
        id: "m2",
        role: "user",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [{ type: "text", text: "Question 2" }],
      },
      {
        id: "m3",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 32, 0).getTime(),
        parts: [{ type: "text", text: "Response" }],
      },
    ];
    const result = formatLogEntries(messages);
    const userHeadingCount = (result.match(/#### 用户/g) || []).length;
    expect(userHeadingCount).toBe(1);
    const aiHeadingCount = (result.match(/#### AI/g) || []).length;
    expect(aiHeadingCount).toBe(1);
  });

  it("uses adaptive fencing for content with triple backticks", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [
          {
            type: "text",
            text: "Code example:\n```\necho hello\n```",
          },
        ],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).toContain("````");
  });

  it("does not truncate long text content", () => {
    const longText = "a".repeat(600);
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "user",
        createdAt: new Date(2026, 6, 13, 14, 30, 0).getTime(),
        parts: [{ type: "text", text: longText }],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).toContain(longText);
  });

  it("skips step-start and step-finish parts", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [
          { type: "step-start" },
          { type: "text", text: "visible response" },
          { type: "step-finish" },
        ],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).not.toContain("step-start");
    expect(result).not.toContain("step-finish");
    expect(result).toContain("visible response");
  });

  it("strips ANSI escape codes from text", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [{ type: "text", text: "Hello \x1B[32mWorld\x1B[0m" }],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).not.toContain("\x1B[32m");
    expect(result).toContain("Hello World");
  });

  it("strips ANSI escape codes from tool output", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [
          {
            type: "tool",
            tool: "Read",
            state: {
              status: "completed",
              input: { filePath: "/project/file.ts" },
              output: "Output \x1B[31merror\x1B[0m here",
            },
          },
        ],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).not.toContain("\x1B[31m");
    expect(result).toContain("Output error here");
  });

  it("formats tool output without leading spaces", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [
          {
            type: "tool",
            tool: "Read",
            state: {
              status: "completed",
              input: { filePath: "/project/server.ts" },
              output: "file contents",
            },
          },
        ],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).toContain("file: /project/server.ts");
    expect(result).not.toContain(" file: /project/server.ts");
    expect(result).toContain("file contents");
    expect(result).not.toContain(" file contents");
  });

  it("truncates long tool output", () => {
    const longOutput = "b".repeat(600);
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [
          {
            type: "tool",
            tool: "Read",
            state: {
              status: "completed",
              input: { file_path: "/project/file.ts" },
              output: longOutput,
            },
          },
        ],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).not.toContain(longOutput);
  });

  it("formats file image part with localPath", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "user",
        createdAt: new Date(2026, 6, 13, 14, 30, 0).getTime(),
        parts: [
          {
            type: "file",
            filename: "diagram.png",
            url: "data:image/png;base64,abc",
            mime: "image/png",
            localPath: "images/20260713-diagram-0.png",
          },
        ],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).toContain("![diagram.png](images/20260713-diagram-0.png)");
  });

  it("formats file non-image part inline", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "user",
        createdAt: new Date(2026, 6, 13, 14, 30, 0).getTime(),
        parts: [
          {
            type: "file",
            filename: "data.csv",
            url: "https://example.com/data.csv",
            mime: "text/csv",
          },
        ],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).toContain("[File] data.csv (text/csv)");
  });

  it("formats unknown part type as placeholder", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [{ type: "custom_block", data: "something" }],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).toContain("*[custom_block part]*");
  });

  it("includes error in tool output when present", () => {
    const messages: MessageData[] = [
      {
        id: "m1",
        role: "assistant",
        createdAt: new Date(2026, 6, 13, 14, 31, 0).getTime(),
        parts: [
          {
            type: "tool",
            tool: "Bash",
            state: {
              status: "error",
              input: { command: "bad_cmd" },
              error: "Command failed with exit code 1",
            },
          },
        ],
      },
    ];
    const result = formatLogEntries(messages);
    expect(result).toContain("Command failed with exit code 1");
  });
});

describe("summarizeToolInput", () => {
  it("summarizes Read tool input", () => {
    expect(summarizeToolInput("Read", { file_path: "/project/server.ts" })).toBe(
      "file: /project/server.ts"
    );
  });

  it("summarizes Glob tool input", () => {
    expect(summarizeToolInput("Glob", { pattern: "**/*.ts" })).toBe(
      "pattern: **/*.ts"
    );
  });

  it("summarizes Grep tool input", () => {
    expect(
      summarizeToolInput("Grep", { pattern: "TODO", path: "/src" })
    ).toBe("pattern: TODO, path: /src");
  });

  it("summarizes Bash tool input", () => {
    expect(
      summarizeToolInput("Bash", { command: "npm run build && npm test" })
    ).toBe("command: npm run build && npm test");
  });

  it("truncates long Bash command to 120 chars", () => {
    const longCmd = "a".repeat(150);
    expect(summarizeToolInput("Bash", { command: longCmd })).toBe(
      `command: ${"a".repeat(120)}`
    );
  });

  it("summarizes Edit tool input", () => {
    expect(
      summarizeToolInput("Edit", { file_path: "/project/file.ts" })
    ).toBe("file: /project/file.ts");
  });

  it("summarizes Write tool input", () => {
    expect(
      summarizeToolInput("Write", { file_path: "/project/new.ts" })
    ).toBe("file: /project/new.ts");
  });

  it("summarizes Task/Agent tool input", () => {
    expect(
      summarizeToolInput("Task", { description: "Explore the codebase for patterns" })
    ).toBe("Explore the codebase for patterns");
  });

  it("truncates Task description to 80 chars", () => {
    const longDesc = "a".repeat(100);
    expect(summarizeToolInput("Task", { description: longDesc })).toBe(
      "a".repeat(80)
    );
  });

  it("summarizes unknown tool by listing first 3 input keys", () => {
    expect(
      summarizeToolInput("Custom", { key1: "val1", key2: "val2", key3: "val3", key4: "val4" })
    ).toBe("key1, key2, key3");
  });
});

describe("extractTopicFromMessage", () => {
  it("returns clean text under maxLength", () => {
    expect(extractTopicFromMessage("Hello world", 50)).toBe("Hello world");
  });

  it("truncates long text to maxLength with word boundary", () => {
    const text = "Help me create a very long topic that should be truncated";
    const result = extractTopicFromMessage(text, 30);
    expect(result.length).toBeLessThanOrEqual(30);
  });

  it("replaces newlines with spaces", () => {
    expect(extractTopicFromMessage("Line1\nLine2", 50)).toBe("Line1 Line2");
  });

  it("collapses multiple spaces", () => {
    expect(extractTopicFromMessage("a   b   c", 50)).toBe("a b c");
  });

  it("returns 'untitled' for empty text", () => {
    expect(extractTopicFromMessage("", 50)).toBe("untitled");
  });
});
