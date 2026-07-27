# opencode-session-recorder - 开发文档

## 项目文件架构

```
opencode-session-recorder/
├── .git/
├── .gitignore
├── .superpowers/
│   └── sdd/
│       ├── .gitignore
│       ├── final-fix-report.md
│       ├── progress.md
│       ├── review-*.diff
│       └── task-*-report.md
├── sessions/
├── dist/
│   ├── index.js
│   ├── index.js.map
│   └── index.d.ts
├── node_modules/
├── src/
│   ├── index.ts              # 插件入口，事件分发与主流程
│   ├── types.ts              # 类型定义与默认配置
│   ├── session-tracker.ts    # 会话内存追踪（创建、查询、删除、子会话管理）
│   ├── formatter.ts          # Markdown 格式化输出
│   ├── file-manager.ts       # 文件系统操作（目录创建、文件写入、图片保存）
│   └── utils.ts              # 工具函数（截断、时间格式化、ShortSid 计算等）
├── tests/
│   ├── formatter.test.ts
│   ├── file-manager.test.ts
│   ├── session-tracker.test.ts
│   ├── utils.test.ts
│   └── integration.test.ts
├── eslint.config.mjs
├── LICENSE
├── package.json
├── package-lock.json
├── tsconfig.json
├── tsup.config.ts
└── vitest.config.ts
```

## 启动顺序与脚本

### 1. 安装依赖

```bash
npm install
```

### 2. 构建项目

```bash
npm run build
```

使用 [tsup](https://tsup.egoist.dev/) 将 `src/index.ts` 打包为 ESM 格式输出到 `dist/`，同时生成 `.d.ts` 类型声明文件。

### 3. 运行测试

```bash
npm test          # 运行全部测试（vitest run）
npm run test:watch  # 监听模式（vitest）
```

### 4. 代码检查

```bash
npm run lint       # ESLint 检查 src 目录下所有 .ts 文件
npm run typecheck  # TypeScript 类型检查（不生成文件）
```

### 5. 发布准备

```bash
npm run prepublishOnly  # 构建后发布
```

## 配置文件参数说明

### tsconfig.json

| 参数 | 值 | 说明 |
|------|-----|------|
| `target` | `ES2022` | 编译目标 |
| `module` | `ESNext` | 模块系统 |
| `moduleResolution` | `bundler` | 模块解析策略 |
| `outDir` | `./dist` | 输出目录 |
| `rootDir` | `./src` | 源码根目录 |
| `declaration` | `true` | 生成 .d.ts 声明文件 |
| `strict` | `true` | 严格模式 |
| `verbatimModuleSyntax` | `true` | 强制 ESM import/export 语法 |
| `noUnusedLocals` | `true` | 禁止未使用的局部变量 |
| `noUnusedParameters` | `true` | 禁止未使用的参数 |

### tsup.config.ts

| 参数 | 值 | 说明 |
|------|-----|------|
| `entry` | `["src/index.ts"]` | 入口文件 |
| `format` | `["esm"]` | 输出 ESM 格式 |
| `dts` | `true` | 生成类型声明 |
| `clean` | `true` | 构建前清理 dist |
| `sourcemap` | `true` | 生成 source map |
| `external` | `@opencode-ai/plugin`, `@opencode-ai/sdk` | 外部依赖不打包 |
| `treeshake` | `true` | 启用 tree-shaking |
| `minify` | `false` | 不压缩 |

### vitest.config.ts

| 参数 | 值 | 说明 |
|------|-----|------|
| `globals` | `true` | 启用全局 API |
| `environment` | `node` | Node.js 运行环境 |
| `include` | `["tests/**/*.test.ts"]` | 测试文件匹配 |
| `coverage.provider` | `v8` | 覆盖率引擎 |
| `coverage.reporter` | `["text", "json", "html"]` | 覆盖率报告格式 |

## 事件钩子（Event Hooks）

插件通过监听 OpenCode 事件驱动会话记录，不暴露 HTTP API。事件处理入口位于 `src/index.ts:125`。

| 事件类型 | 触发时机 | 处理逻辑 |
|----------|----------|----------|
| `session.created` | 新会话创建时 | 在内存中创建会话记录，区分主会话与子会话（parentID） |
| `session.updated` | 会话标题更新时 | 同步更新内存中的会话标题 |
| `session.idle` | 会话进入空闲状态 | 防抖后自动保存会话到 Markdown 文件（默认 2 秒延迟） |
| `session.deleted` | 会话被删除时 | 取消待处理的防抖写入，强制保存一次后清除内存记录 |

## 技术栈

- **语言**: TypeScript (ES2022, ESM)
- **运行时**: Node.js >= 18.0.0
- **构建工具**: tsup
- **测试框架**: Vitest
- **代码检查**: ESLint + typescript-eslint
- **依赖**: `@opencode-ai/plugin`, `@opencode-ai/sdk`