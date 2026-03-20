# 技术设计文档

## 概述

Claude Anywhere 是一个基于 Node.js + Fastify 的消息网关服务。它通过 Webhook 接收飞书、企业微信等平台的用户消息，将消息路由到 Claude Code CLI 执行，并将执行结果回传给用户。

核心设计原则：

- 平台无关性：通过统一的 Adapter 接口隔离各平台差异
- 可靠性：超时控制、重试机制、并发限制
- 安全性：签名验证、凭证环境变量化、日志脱敏
- 可观测性：结构化日志、健康检查端点

## 架构

```mermaid
graph TD
    A[飞书 / 企业微信] -->|HTTP POST /webhook/:platform| B[Fastify HTTP Server]
    B --> C[Webhook Router]
    C --> D[Platform Adapter]
    D -->|parseMessage / verifySignature| E[Dispatcher]
    E -->|Session 管理| F[Session Store]
    E --> G[Executor]
    G -->|child_process.spawn| H[Claude Code CLI]
    H -->|stdout / stderr| G
    G --> I[Result Handler]
    I -->|分段 / 重试| D
    D -->|sendMessage| A
    J[/health] --> B
```

### 请求生命周期

1. 平台推送 Webhook 事件到 `/webhook/:platform`
2. Router 找到对应 Adapter，调用 `verifySignature` 验证签名
3. Adapter 调用 `parseMessage` 解析出标准化消息对象
4. Dispatcher 判断是否为内置指令（`/reset`、`/help`），否则交给 Executor
5. Executor 通过 `child_process.spawn` 调用 `claude` CLI，收集输出
6. Result Handler 将输出分段，通过 Adapter 的 `sendMessage` 回传

## 组件与接口

### 统一平台接口 `IPlatformAdapter`

```typescript
interface ParsedMessage {
  platform: string; // 'feishu' | 'wecom'
  senderId: string; // 发送者唯一 ID
  sessionId: string; // 会话 ID（群聊 ID 或私聊 ID）
  text: string; // 消息文本
  rawEvent: unknown; // 原始事件对象，供适配器内部使用
}

interface IPlatformAdapter {
  /** 验证 Webhook 请求签名，返回是否合法 */
  verifySignature(req: FastifyRequest): boolean;

  /** 解析平台事件，返回标准化消息；非文本消息返回 null */
  parseMessage(req: FastifyRequest): ParsedMessage | null;

  /** 向指定会话发送消息 */
  sendMessage(sessionId: string, text: string): Promise<void>;
}
```

### Webhook Router

- 路径：`POST /webhook/:platform`
- 职责：根据 `:platform` 参数查找已注册的 Adapter，委托验签和解析
- 注册机制：`adapterRegistry.register(platform: string, adapter: IPlatformAdapter)`
- 验签失败立即返回 HTTP 401，不进入后续流程

### Dispatcher

```typescript
interface IDispatcher {
  dispatch(message: ParsedMessage): Promise<void>;
}
```

- 内置指令处理：`/reset`、`/help`
- 并发检查：同一 `senderId` 已有任务时拒绝新任务
- Session 管理：通过 `SessionStore` 维护用户上下文

### Executor

```typescript
interface ExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
}

interface IExecutor {
  execute(userId: string, command: string): Promise<ExecutionResult>;
}
```

- 使用 `child_process.spawn('claude', ['--print', command])`
- 超时通过 `AbortController` + `setTimeout` 实现
- 每个用户最多 1 个并发执行

### Result Handler

- 按平台字数限制分割文本（飞书 4000 字，企业微信 2048 字）
- 分段格式：在每段末尾追加 `（第 N 条 / 共 M 条）`
- 发送失败时最多重试 3 次，间隔 2 秒

### Session Store

```typescript
interface Session {
  userId: string;
  sessionId: string;
  isExecuting: boolean;
  createdAt: Date;
}

interface ISessionStore {
  get(userId: string): Session | undefined;
  set(userId: string, session: Session): void;
  delete(userId: string): void;
}
```

内存实现（`Map`），无需持久化。

## 数据模型

### 环境变量配置

| 变量名                      | 必填 | 默认值   | 说明                    |
| --------------------------- | ---- | -------- | ----------------------- |
| `PORT`                      | 否   | `3000`   | HTTP 监听端口           |
| `FEISHU_APP_ID`             | 是   | —        | 飞书应用 ID             |
| `FEISHU_APP_SECRET`         | 是   | —        | 飞书应用 Secret         |
| `FEISHU_VERIFICATION_TOKEN` | 是   | —        | 飞书事件验证 Token      |
| `WECOM_CORP_ID`             | 是   | —        | 企业微信企业 ID         |
| `WECOM_TOKEN`               | 是   | —        | 企业微信 URL 验证 Token |
| `WECOM_ENCODING_AES_KEY`    | 是   | —        | 企业微信消息加解密 Key  |
| `CLAUDE_EXEC_TIMEOUT_MS`    | 否   | `300000` | CLI 执行超时（毫秒）    |
| `LOG_LEVEL`                 | 否   | `info`   | 日志级别                |

### 目录结构

```
src/
├── index.ts                  # 入口：启动 Fastify，注册路由
├── config.ts                 # 环境变量校验与加载
├── adapters/
│   ├── interface.ts          # IPlatformAdapter 接口定义
│   ├── registry.ts           # AdapterRegistry
│   ├── feishu.ts             # 飞书适配器
│   └── wecom.ts              # 企业微信适配器
├── dispatcher.ts             # Dispatcher 实现
├── executor.ts               # Executor 实现
├── session.ts                # SessionStore 实现
├── result-handler.ts         # 文本分割与重试发送
└── logger.ts                 # 结构化日志（基于 pino）
```

### 日志结构

每条日志为 JSON 对象：

```json
{
  "timestamp": "2024-01-01T00:00:00.000Z",
  "level": "info",
  "requestId": "req-uuid",
  "platform": "feishu",
  "userId": "ou_xxx",
  "message": "...",
  "durationMs": 1234
}
```

敏感字段（`token`、`secret`、`key`）在序列化前替换为 `***`。

## 正确性属性

_属性（Property）是在系统所有合法执行路径上都应成立的特征或行为——本质上是对系统应做什么的形式化陈述。属性是人类可读规范与机器可验证正确性保证之间的桥梁。_

### 属性 1：无效签名请求被拒绝

_对任意_ 平台的 Webhook 请求，若其签名验证失败（签名缺失、篡改或使用错误密钥），系统应返回 HTTP 401 状态码，且不执行任何后续处理逻辑。

**验证需求：1.5、6.5**

---

### 属性 2：消息解析完整性

_对任意_ 平台（飞书或企业微信）发来的合法文本消息事件，`parseMessage` 的返回值应包含非空的 `senderId`、`sessionId` 和 `text` 三个字段。

**验证需求：2.2、2.3**

---

### 属性 3：非文本消息被拒绝

_对任意_ 非文本类型的消息（图片、文件、语音等），`parseMessage` 应返回 `null`，系统应向发送者回复"暂不支持该消息类型，请发送文字指令"。

**验证需求：2.4**

---

### 属性 4：并发任务被拒绝

_对任意_ 用户，若该用户已有一个正在执行的任务，则新发来的消息应被 Dispatcher 拒绝，并回复"上一条指令仍在执行中，请等待完成后再发送新指令"，且不启动新的 CLI 子进程。

**验证需求：3.5、4.7**

---

### 属性 5：CLI 输出完整收集

_对任意_ CLI 执行，最终的 `ExecutionResult` 中 `stdout` 字段应包含子进程产生的全部标准输出内容，`stderr` 字段应包含全部标准错误输出内容，不得有截断或丢失。

**验证需求：4.2、4.3**

---

### 属性 6：非零退出码产生错误结果

_对任意_ 非零退出码（1 到 255），Executor 应将其包含在 `ExecutionResult` 中，且回传给用户的消息应包含错误信息，而非空响应。

**验证需求：4.6**

---

### 属性 7：长文本分割不超过平台限制

_对任意_ 需要发送的文本内容，经 Result Handler 分割后，每一段的字符数应严格不超过对应平台的单条消息字数限制（飞书 4000 字，企业微信 2048 字），且所有分段拼接后应与原始内容等价。

**验证需求：5.2**

---

### 属性 8：分段消息包含序号标注

_对任意_ 被分割为多段的文本，每一段末尾应包含格式为"（第 N 条 / 共 M 条）"的标注，其中 N 为当前段序号（从 1 开始），M 为总段数，且所有段的 M 值相同。

**验证需求：5.3**

---

### 属性 9：必需环境变量缺失时启动失败

_对任意_ 必需环境变量的子集，若该子集中任意一个变量缺失，服务启动时应输出包含该变量名的错误信息并退出进程，而非以未定义状态运行。

**验证需求：6.1**

---

### 属性 10：日志中敏感字段被脱敏

_对任意_ 包含 `token`、`secret`、`key`、`password` 等敏感字段的对象，将其序列化为日志输出时，这些字段的值应被替换为 `***`，原始值不得出现在日志中。

**验证需求：6.4**

---

### 属性 11：日志格式包含必需字段

_对任意_ 日志调用，输出的 JSON 对象应包含 `timestamp`、`level`、`requestId` 和 `message` 四个字段，且 `timestamp` 为合法的 ISO 8601 格式，`level` 为有效的日志级别值。

**验证需求：7.1**

---

### 属性 12：消息处理日志包含追踪字段

_对任意_ 用户消息的处理过程，系统应记录包含 `platform`、`userId`、指令摘要（前 50 字）和 `durationMs` 字段的日志条目。

**验证需求：7.3**

---

### 属性 13：CLI 执行日志包含进程信息

_对任意_ CLI 子进程的启动和退出事件，系统应记录包含进程 ID（`pid`）、`exitCode` 和 `durationMs` 字段的日志条目。

**验证需求：7.4**

---

## 错误处理

### 签名验证失败

- 返回 HTTP 401，记录 WARN 级别日志（含平台名、请求 IP）
- 不进入消息解析流程

### 消息解析异常

- 捕获 Adapter 抛出的异常，返回 HTTP 200（避免平台重试）
- 记录 ERROR 级别日志，含原始请求体摘要

### CLI 执行超时

- 通过 `AbortController` 终止子进程（`SIGTERM`，1 秒后 `SIGKILL`）
- 向用户回传"任务执行超时，已自动终止"
- 清除该用户的 `isExecuting` 状态

### CLI 非零退出

- 将 stderr 内容包含在回传消息中
- 记录 WARN 级别日志，含退出码和 stderr 摘要

### 结果回传失败

- 指数退避重试，最多 3 次，基础间隔 2 秒
- 3 次失败后记录 ERROR 日志，含用户 ID、会话 ID、失败原因
- 不再重试，避免消息平台 API 限流

### 未注册平台

- 返回 HTTP 404，记录 WARN 日志

## 测试策略

### 双轨测试方法

本项目采用单元测试与属性测试相结合的方式：

- **单元测试**：验证具体示例、边界条件和集成点
- **属性测试**：验证对所有输入都应成立的普遍属性

两者互补，共同保证系统正确性。

### 单元测试重点

- 飞书 challenge 验证响应格式（需求 1.3）
- 企业微信 URL 验证响应格式（需求 1.4）
- `/reset` 指令清除 Session（需求 3.3）
- `/help` 指令返回帮助文本（需求 3.4）
- CLI 超时终止行为（需求 4.5）
- 结果回传重试 3 次后放弃（需求 5.4、5.5）
- 执行开始时发送"正在处理中"提示（需求 5.6）
- `.env` 文件加载（需求 6.2）
- `/health` 端点响应格式（需求 7.2）
- `LOG_LEVEL` 配置读取（需求 7.5）

### 属性测试配置

使用 **fast-check**（TypeScript 属性测试库）。

每个属性测试最少运行 **100 次**迭代。每个测试用注释标注对应的设计属性：

```typescript
// Feature: claude-anywhere, Property 7: 长文本分割不超过平台限制
it.prop([fc.string({ minLength: 1 }), fc.constantFrom("feishu", "wecom")])(
  "分割后每段不超过平台字数限制",
  (text, platform) => {
    const limit = platform === "feishu" ? 4000 : 2048;
    const segments = splitMessage(text, limit);
    return segments.every((seg) => seg.length <= limit);
  },
);
```

### 属性测试覆盖矩阵

| 属性编号 | 属性名称                   | 测试模块                 |
| -------- | -------------------------- | ------------------------ |
| 属性 1   | 无效签名请求被拒绝         | `webhook.test.ts`        |
| 属性 2   | 消息解析完整性             | `adapters.test.ts`       |
| 属性 3   | 非文本消息被拒绝           | `adapters.test.ts`       |
| 属性 4   | 并发任务被拒绝             | `dispatcher.test.ts`     |
| 属性 5   | CLI 输出完整收集           | `executor.test.ts`       |
| 属性 6   | 非零退出码产生错误结果     | `executor.test.ts`       |
| 属性 7   | 长文本分割不超过平台限制   | `result-handler.test.ts` |
| 属性 8   | 分段消息包含序号标注       | `result-handler.test.ts` |
| 属性 9   | 必需环境变量缺失时启动失败 | `config.test.ts`         |
| 属性 10  | 日志中敏感字段被脱敏       | `logger.test.ts`         |
| 属性 11  | 日志格式包含必需字段       | `logger.test.ts`         |
| 属性 12  | 消息处理日志包含追踪字段   | `logger.test.ts`         |
| 属性 13  | CLI 执行日志包含进程信息   | `executor.test.ts`       |
