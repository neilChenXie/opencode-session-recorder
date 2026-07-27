# opencode-session-recorder

OpenCode 插件，自动将 OpenCode 会话对话记录为结构化的 Markdown 文件。支持主会话与子会话（Subagent）的完整记录，包括文本对话、工具调用、文件附件及 Base64 图片的本地持久化。

## 安装

### 1. 配置插件

在项目或全局的 `opencode.json` 中添加插件声明：

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugin": ["opencode-session-recorder"]
}
```

OpenCode 启动时会自动使用 Bun 从 npm 安装并加载该插件。

### 2. 自定义配置（可选）

在 `opencode.json` 中添加自定义配置项：

```json
{
  "plugin": ["opencode-session-recorder"],
  "opencode-session-recorder": {
    "saveDirectory": "./sessions",
    "localEnabled": true,
    "maxTopicLength": 30,
    "debounceMs": 2000,
    "maxContentLength": 500
  }
}
```

| 参数 | 默认值 | 说明 |
|------|--------|------|
| `saveDirectory` | `"./sessions"` | 会话文件保存目录（相对于项目根目录） |
| `localEnabled` | `true` | 是否启用本地文件保存 |
| `maxTopicLength` | `30` | 文件名中话题部分的最大长度 |
| `debounceMs` | `2000` | 会话空闲后防抖延迟（毫秒），避免频繁写入 |
| `maxContentLength` | `500` | 单条消息内容的最大截断长度 |

## 运行效果

插件安装后，每次 OpenCode 会话完成后会自动在 `sessions/` 目录下生成 Markdown 文件，文件名格式：

```
YYYY-MM-DD-HH-MM-SS-{shortSid}-{sanitized_topic}.md
```

示例：

```
sessions/
├── 2026-07-27-15-30-00-a1b2c3d4-项目初始化.md
├── 2026-07-27-16-45-12-e5f6g7h8-修复登录Bug.md
├── 2026-07-27-16-45-12-e5f6g7h8-修复登录Bug/
│   └── images/
│       └── screenshot_001.png
```

## 生成的 Markdown 文件格式

```markdown
# YYYY-MM-DD HH:MM:SS-{标题}

## 基本信息

* session id：{完整会话ID}
* created：{创建时间}

### 对话记录

#### 用户
HH:MM:SS 用户问题内容
------------------

#### AI
HH:MM:SS [答复]
AI回复内容
------------------

HH:MM:SS [tool]:ToolName
工具输入/输出摘要
------------------

### 子会话
（子会话的对话记录，格式同上）
```

- 图片附件（Base64 data URL）会提取保存到 `images/` 子目录，Markdown 中引用相对路径 `![filename](images/xxx.png)`
- 推理过程（reasoning parts）会被过滤，不会写入文件
- 内容超过 `maxContentLength` 的部分会被截断并追加 `...`

## 许可证

MIT License - 详见 [LICENSE](./LICENSE)