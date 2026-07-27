import type {
  MessageData,
  PartData,
  TextPartData,
  ToolPartData,
  FilePartData,
  ChildSessionData,
} from "./types.js";
import { truncate, formatTimestamp, formatDateTime, fenceLength, stripAnsi } from "./utils.js";
import { DEFAULT_CONFIG } from "./types.js";

export function formatSession(
  title: string,
  createdAt: Date,
  sessionId: string,
  messages: MessageData[],
  childSessions: ChildSessionData[]
): string {
  const lines: string[] = [];

  const dateTimeStr = formatDateTime(createdAt);
  const headerTitle = truncate(title, 50);
  lines.push(`# ${dateTimeStr}-${headerTitle}`);
  lines.push("");
  lines.push("## 基本信息");
  lines.push("");
  lines.push(`* session id：${sessionId}`);
  lines.push(`* created：${dateTimeStr}`);
  lines.push("");
  lines.push("### 对话记录");
  lines.push("");

  lines.push(formatLogEntries(messages));

  if (childSessions.length > 0) {
    lines.push("### 子会话");
    lines.push("");

    for (const child of childSessions) {
      lines.push(formatLogEntries(child.messages));
    }
  }

  return lines.join("\n");
}

export function formatLogEntries(messages: MessageData[]): string {
  const lines: string[] = [];
  let currentRole: "user" | "assistant" | null = null;

  for (const message of messages) {
    const role = message.role;
    const ts = formatTimestamp(new Date(message.createdAt));

    if (role !== currentRole) {
      currentRole = role;
      lines.push(`#### ${role === "user" ? "用户" : "AI"}`);
      lines.push("");
    }

    for (const part of message.parts) {
      const entryLines = formatPartEntry(part, ts, role);
      if (entryLines.length === 0) continue;
      for (const line of entryLines) {
        lines.push(line);
      }
      lines.push("");
      lines.push("------------------");
      lines.push("");
    }
  }

  return lines.join("\n");
}

function formatPartEntry(part: PartData, ts: string, role: "user" | "assistant"): string[] {
  if (part.type === "reasoning") {
    return [];
  }

  if (part.type === "step-start" || part.type === "step-finish") {
    return [];
  }

  if (part.type === "text" && "text" in part) {
    const textPart = part as TextPartData;
    const content = stripAnsi(textPart.text);
    const f = "`".repeat(fenceLength(content));

    if (role === "assistant") {
      return [`${ts} [答复]`, f, content, f];
    }
    return [f, `${ts} ${content}`, f];
  }

  if (part.type === "tool" && "tool" in part && "state" in part) {
    const toolPart = part as ToolPartData;
    const inputSummary = summarizeToolInput(toolPart.tool, toolPart.state.input || {});
    const output = toolPart.state.output
      ? truncate(stripAnsi(toolPart.state.output), DEFAULT_CONFIG.maxContentLength)
      : "";
    const error = toolPart.state.error ? stripAnsi(toolPart.state.error) : "";
    const combined = `${inputSummary}\n${output}\n${error}`;
    const f = "`".repeat(fenceLength(combined));

    const entryLines: string[] = [`${ts} [tool]:${toolPart.tool}`, f, inputSummary];
    if (output) {
      entryLines.push(output);
    }
    if (error) {
      entryLines.push(`Error: ${error}`);
    }
    entryLines.push(f);
    return entryLines;
  }

  if (part.type === "file" && "url" in part && "mime" in part) {
    const filePart = part as FilePartData;
    if (filePart.localPath && filePart.mime.startsWith("image/")) {
      return [`![${filePart.filename || "image"}](${filePart.localPath})`];
    }
    return [`[File] ${filePart.filename || "unnamed"} (${filePart.mime})`];
  }

  return [`*[${part.type} part]*`];
}

export function summarizeToolInput(toolName: string, input: Record<string, unknown>): string {
  const filePath = String(input.file_path || input.filePath || "");
  const pattern = String(input.pattern || "");
  const path = String(input.path || "");
  const command = String(input.command || "");
  const description = String(input.description || input.name || "");

  switch (toolName) {
    case "Read":
      return `file: ${filePath}`;
    case "Glob":
      return `pattern: ${pattern}`;
    case "Grep":
      return `pattern: ${pattern}, path: ${path}`;
    case "Bash":
      return `command: ${command.slice(0, 120)}`;
    case "Edit":
      return `file: ${filePath}`;
    case "Write":
      return `file: ${filePath}`;
    case "Task":
    case "Agent":
      return description.slice(0, 80);
    default:
      const keys = Object.keys(input).slice(0, 3);
      return keys.join(", ");
  }
}

export function extractTopicFromMessage(messageText: string, maxLength: number): string {
  const cleaned = messageText
    .replace(/\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "untitled";
  if (cleaned.length <= maxLength) return cleaned;

  const truncated = cleaned.substring(0, maxLength);
  const lastSpace = truncated.lastIndexOf(" ");

  if (lastSpace > maxLength * 0.5) {
    return truncated.substring(0, lastSpace);
  }

  return truncated;
}
