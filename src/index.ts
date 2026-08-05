import path from 'path';
import { fileURLToPath } from 'url';
import type { Hooks, Config } from '@opencode-ai/plugin';
import type { Event } from '@opencode-ai/sdk';
import {
  DEFAULT_CONFIG,
  type MessageData,
  type ChildSessionData,
} from './types.js';
import {
  ensureDirectory,
  writeSessionFile,
  isBase64ImageUrl,
  saveImageFromBase64,
  generateFilename,
  findExistingFileByShortSid,
} from './file-manager.js';
import {
  createSession,
  getSession,
  deleteSession,
  getChildSessions,
  updateSessionTitle,
} from './session-tracker.js';
import { computeShortSid } from './utils.js';
import { formatSession, extractTopicFromMessage } from './formatter.js';

interface SessionCreatedEvent {
  type: 'session.created';
  properties: {
    info: {
      id: string;
      parentID?: string;
      title?: string;
    };
  };
}

interface SessionIdleEvent {
  type: 'session.idle';
  properties: {
    sessionID: string;
  };
}

interface SessionDeletedEvent {
  type: 'session.deleted';
  properties: {
    info: {
      id: string;
    };
  };
}

interface SessionUpdatedEvent {
  type: 'session.updated';
  properties: {
    info: {
      id: string;
      title?: string;
    };
  };
}

type OpencodeClient = {
  session: {
    messages: (options: {
      path: { id: string };
      query: { directory: string };
    }) => Promise<{ data?: RawMessage[] }>;
  };
};

interface RawMessage {
  id: string;
  role: 'user' | 'assistant';
  time?: { created?: number };
}

interface RawPart {
  id: string;
  type: string;
  text?: string;
  tool?: string;
  state?: {
    status: string;
    input?: Record<string, unknown>;
    output?: string;
    title?: string;
    error?: string;
  };
  filename?: string;
  url?: string;
  mime?: string;
}

const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * 插件所在目录（dist/），用于定位相对于插件根目录的 skills 目录
 * ESM 环境下通过 import.meta.url 获取当前文件路径，再取其父目录
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 本项目 skills 目录的绝对路径
 * __dirname 指向 dist/，向上一级即为项目根目录，再拼接 skills/ 子目录
 */
const skillsDir = path.resolve(__dirname, '..', 'skills');

/**
 * V1 PluginModule 格式的插件定义
 *
 * 导出格式为 { id, server() }，供 opencode V1 插件加载器识别：
 *   - id: 插件唯一标识，用于 V1 加载器的 resolvePluginId 流程
 *   - server(): V1 插件入口函数，接收 PluginInput 和可选 options，返回 Hooks
 *
 * 注意：虽然 V2 插件格式（{ id, setup(ctx) }）支持 ctx.skill.transform 注册技能来源，
 * 但 V2 的 ConfigExternalPlugin 对本地绝对路径目录使用 pathToFileURL 生成 file:// URL，
 * 而 Node.js 不支持 import 目录 URL，导致 V2 setup 从未被调用且错误被静默吞掉。
 * 因此采用 V1 的 config 钩子注入 skills.paths，经 V1→V2 迁移后由 ConfigSkillPlugin 发现。
 */
const plugin: { id: string; server: (input: { client: unknown; directory: string }, options?: Record<string, unknown>) => Promise<Hooks> } = {
  id: 'opencode-session-recorder',
  async server(input, _options) {
    const { client, directory } = input;
    const typedClient = client as unknown as OpencodeClient;

    const saveDir = DEFAULT_CONFIG.localEnabled
      ? await ensureDirectory(directory, DEFAULT_CONFIG)
      : null;

    if (!saveDir) {
      return {};
    }

    return {
      /**
       * config 钩子：将本项目的 skills 目录注入到运行时配置对象
       *
       * 工作原理：
       *   1. V1 的 config 钩子接收运行时配置对象（Config.get() 返回的缓存单例）
       *   2. 修改 config.skills.paths 添加本插件的 skills 目录路径
       *   3. V1→V2 迁移时，migrate() 将 skills.paths 和 skills.urls 合并为 V2 的 skills 数组
       *   4. V2 的 ConfigSkillPlugin 从迁移后的 skills 数组中发现技能目录
       *
       * 这与 superpowers 插件采用相同模式，是 V1 环境下注册技能的已验证方案。
       */
      config: async (config: Config) => {
        const cfg = config as Record<string, unknown>;
        cfg.skills = cfg.skills || {};
        const skills = cfg.skills as Record<string, unknown>;
        skills.paths = (skills.paths as string[]) || [];
        if (!(skills.paths as string[]).includes(skillsDir)) {
          (skills.paths as string[]).push(skillsDir);
        }
      },
      event: async ({ event }: { event: Event }) => {
        try {
          await handleEvent(event, typedClient, directory, saveDir);
        } catch {
        }
      },
    };
  },
};

/**
 * 会话事件处理主函数
 * 根据事件类型分发到对应的处理函数
 * @param event - 会话事件对象
 * @param client - Opencode 客户端实例
 * @param directory - 会话目录路径
 * @param saveDir - 文件保存目录路径
 * @returns Promise<void>
 */
async function handleEvent(
  event: Event,
  client: OpencodeClient,
  directory: string,
  saveDir: string
): Promise<void> {
  switch (event.type) {
    case 'session.created':
      handleSessionCreated(event as SessionCreatedEvent);
      break;
    case 'session.updated':
      handleSessionUpdated(event as SessionUpdatedEvent);
      break;
    case 'session.idle':
      handleSessionIdle(event as SessionIdleEvent, client, directory, saveDir);
      break;
    case 'session.status':
      handleSessionStatus(event, client, directory, saveDir);
      break;
    case 'session.deleted':
      await handleSessionDeleted(event as SessionDeletedEvent, client, directory, saveDir);
      break;
  }
}

/**
 * 处理会话状态变更事件
 * 当会话状态变为 idle 时，触发会话保存
 * @param event - 会话事件对象
 * @param client - Opencode 客户端实例
 * @param directory - 会话目录路径
 * @param saveDir - 文件保存目录路径
 * @returns void
 */
function handleSessionStatus(
  event: Event,
  client: OpencodeClient,
  directory: string,
  saveDir: string
): void {
  const properties = event.properties as { sessionID?: string; status?: { type: string } };
  if (properties?.status?.type === 'idle' && properties.sessionID) {
    handleSessionIdle(
      { type: 'session.idle', properties: { sessionID: properties.sessionID } } as SessionIdleEvent,
      client,
      directory,
      saveDir
    );
  }
}

/**
 * 处理会话创建事件
 * 创建新会话记录，支持主会话和子会话
 * @param event - 会话创建事件，包含会话信息
 * @returns void
 */
function handleSessionCreated(event: SessionCreatedEvent): void {
  const { info } = event.properties;
  if (!info?.id) return;

  if (!info.parentID) {
    createSession(info.id, info.title || '', '');
  } else {
    createSession(info.id, info.title || 'Subagent', '', info.parentID);
  }
}

/**
 * 处理会话更新事件
 * 更新会话标题
 * @param event - 会话更新事件，包含会话ID和可选的新标题
 * @returns void
 */
function handleSessionUpdated(event: SessionUpdatedEvent): void {
  const { info } = event.properties;
  if (!info?.id) return;

  if (info.title) {
    updateSessionTitle(info.id, info.title);
  }
}

/**
 * 处理会话空闲事件
 * 使用防抖机制，延迟保存会话内容到文件
 * @param event - 会话空闲事件，包含会话ID
 * @param client - Opencode 客户端实例
 * @param directory - 会话目录路径
 * @param saveDir - 文件保存目录路径
 * @returns void
 */
function handleSessionIdle(
  event: SessionIdleEvent,
  client: OpencodeClient,
  directory: string,
  saveDir: string
): void {
  const { sessionID } = event.properties;
  if (!sessionID) return;

  const existing = debounceTimers.get(sessionID);
  if (existing) {
    clearTimeout(existing);
  }

  debounceTimers.set(
    sessionID,
    setTimeout(() => {
      void saveSessionToFile(sessionID, client, directory, saveDir);
      debounceTimers.delete(sessionID);
    }, DEFAULT_CONFIG.debounceMs)
  );
}

/**
 * 处理会话删除事件
 * 清除对应的防抖定时器，立即保存会话内容，然后删除会话记录
 * @param event - 会话删除事件，包含会话ID
 * @param client - Opencode 客户端实例
 * @param directory - 会话目录路径
 * @param saveDir - 文件保存目录路径
 * @returns Promise<void>
 */
async function handleSessionDeleted(
  event: SessionDeletedEvent,
  client: OpencodeClient,
  directory: string,
  saveDir: string
): Promise<void> {
  const { info } = event.properties;
  if (!info?.id) return;

  const timer = debounceTimers.get(info.id);
  if (timer) {
    clearTimeout(timer);
    debounceTimers.delete(info.id);
  }

  await saveSessionToFile(info.id, client, directory, saveDir);
  deleteSession(info.id);
}

/**
 * 保存会话内容到文件
 * 获取会话消息，处理图片，格式化并写入 Markdown 文件
 * @param sessionID - 会话ID
 * @param client - Opencode 客户端实例
 * @param directory - 会话目录路径
 * @param saveDir - 文件保存目录路径
 * @returns Promise<void>
 */
async function saveSessionToFile(
  sessionID: string,
  client: OpencodeClient,
  directory: string,
  saveDir: string
): Promise<void> {
  try {
    let session = getSession(sessionID);
    if (!session) {
      session = createSession(sessionID, '', '');
    }

    if (session.parentID) {
      const parent = getSession(session.parentID);
      if (parent) {
        await saveSessionToFile(session.parentID, client, directory, saveDir);
      }
      return;
    }

    const response = await client.session.messages({
      path: { id: sessionID },
      query: { directory },
    });

    const rawMessages = response.data || [];
    const messages = await convertMessages(rawMessages);

    if (messages.length === 0) {
      return;
    }

    let title = session.title;
    if (!title || title.startsWith('New-session-') || title.startsWith('New session')) {
      const firstUserMessage = messages.find((m) => m.role === 'user');
      if (firstUserMessage) {
        const firstTextPart = firstUserMessage.parts.find(
          (p): p is { type: 'text'; text: string } =>
            p.type === 'text' && 'text' in p
        );
        if (firstTextPart) {
          title = extractTopicFromMessage(
            firstTextPart.text,
            DEFAULT_CONFIG.maxTopicLength
          );
          updateSessionTitle(sessionID, title);
        }
      }
    }

    if (!session.filePath) {
      const shortsid = computeShortSid(sessionID);
      const existingPath = findExistingFileByShortSid(saveDir, shortsid);
      if (existingPath) {
        session.filePath = existingPath;
      } else {
        const filename = generateFilename(title || 'untitled', session.createdAt, DEFAULT_CONFIG, sessionID);
        session.filePath = `${saveDir}/${filename}`;
      }
    }

    const children = getChildSessions(sessionID);
    const childData: ChildSessionData[] = await Promise.all(
      children.map(async (child) => {
        const childResponse = await client.session.messages({
          path: { id: child.id },
          query: { directory },
        });
        const childMessages = await convertMessages(childResponse.data || []);
        return {
          title: child.title,
          createdAt: child.createdAt,
          messages: childMessages,
        };
      })
    );

    await processImagesInMessages(messages, session.filePath, title, session.createdAt);
    for (const child of childData) {
      await processImagesInMessages(child.messages, session.filePath, title, session.createdAt);
    }

    const content = formatSession(
      title,
      session.createdAt,
      sessionID,
      messages,
      childData
    );

    await writeSessionFile(session.filePath, content);
  } catch (error) {
    console.error(`[session-recorder] Error saving session ${sessionID}:`, error);
  }
}

/**
 * 转换原始消息数据为标准消息格式
 * @param rawMessages - 原始消息数组
 * @returns 转换后的标准消息数组
 */
async function convertMessages(rawMessages: RawMessage[]): Promise<MessageData[]> {
  return rawMessages.map((msg) => {
    const info = (msg as unknown as { info?: { id: string; role: string; time?: { created?: number } } }).info || msg;
    const rawParts = (msg as unknown as { parts?: RawPart[] }).parts || [];
    return {
      id: info.id,
      role: info.role as 'user' | 'assistant',
      parts: rawParts.map(convertPart),
      createdAt: (info as { time?: { created?: number } }).time?.created || Date.now(),
    };
  });
}

/**
 * 处理消息中的图片
 * 将 Base64 编码的图片保存为本地文件
 * @param messages - 消息数组
 * @param mdFilePath - Markdown 文件路径
 * @param sessionTitle - 会话标题
 * @param createdAt - 会话创建时间
 * @returns Promise<void>
 */
async function processImagesInMessages(
  messages: MessageData[],
  mdFilePath: string,
  sessionTitle: string,
  createdAt: Date
): Promise<void> {
  let imageIndex = 0;
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type === 'file' && 'url' in part && 'mime' in part) {
        const filePart = part as { type: 'file'; url: string; mime: string; localPath?: string };
        if (filePart.mime.startsWith('image/') && isBase64ImageUrl(filePart.url)) {
          const localPath = await saveImageFromBase64(filePart.url, mdFilePath, sessionTitle, createdAt, imageIndex);
          if (localPath) {
            filePart.localPath = localPath;
            imageIndex++;
          }
        }
      }
    }
  }
}

/**
 * 转换原始消息部分为标准部分格式
 * @param raw - 原始消息部分数据
 * @returns 转换后的标准部分对象
 */
function convertPart(raw: RawPart) {
  switch (raw.type) {
    case 'text':
      return { type: 'text', text: raw.text || '' };
    case 'tool':
      return {
        type: 'tool',
        tool: raw.tool || 'unknown',
        state: {
          status: raw.state?.status || 'unknown',
          input: raw.state?.input,
          output: raw.state?.output,
          title: raw.state?.title,
          error: raw.state?.error,
        },
      };
    case 'file':
      return {
        type: 'file',
        filename: raw.filename,
        url: raw.url || '',
        mime: raw.mime || 'application/octet-stream',
      };
    case 'reasoning':
      return { type: 'reasoning', text: raw.text || '' };
    default:
      return { type: raw.type };
  }
}

export default plugin;
