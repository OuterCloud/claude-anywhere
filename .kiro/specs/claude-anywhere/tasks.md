# 实现计划：Claude Anywhere

## 概述

基于 Node.js + Fastify + TypeScript 构建消息网关服务，按以下顺序逐步实现：项目基础结构 → 核心接口与配置 → 平台适配器 → 指令分发与执行 → 结果回传 → 可观测性。

## 任务

- [x] 1. 初始化项目结构与基础配置

  - 初始化 Node.js + TypeScript 项目，配置 `tsconfig.json`、`package.json`
  - 安装依赖：`fastify`、`pino`、`dotenv`、`fast-check`、`vitest`
  - 按设计文档创建 `src/` 目录结构（空文件占位）
  - _需求：6.1、6.2_

- [x] 2. 实现配置模块（`src/config.ts`）

  - [x] 2.1 实现环境变量加载与校验

    - 使用 `dotenv` 加载 `.env` 文件
    - 校验所有必需环境变量，缺失时输出变量名并 `process.exit(1)`
    - 导出类型化的 `config` 对象
    - _需求：6.1、6.2、6.3_

  - [x] 2.2 为属性 9 编写属性测试（`config.test.ts`）
    - **属性 9：必需环境变量缺失时启动失败**
    - **验证需求：6.1**

- [x] 3. 实现日志模块（`src/logger.ts`）

  - [x] 3.1 实现结构化日志与敏感字段脱敏

    - 基于 `pino` 封装 logger，输出 JSON 格式，包含 `timestamp`、`level`、`requestId`、`message`
    - 实现序列化前将 `token`、`secret`、`key`、`password` 字段替换为 `***`
    - 支持通过 `LOG_LEVEL` 环境变量配置日志级别
    - _需求：7.1、7.5、6.4_

  - [x] 3.2 为属性 10 编写属性测试（`logger.test.ts`）

    - **属性 10：日志中敏感字段被脱敏**
    - **验证需求：6.4**

  - [x] 3.3 为属性 11 编写属性测试（`logger.test.ts`）

    - **属性 11：日志格式包含必需字段**
    - **验证需求：7.1**

  - [x] 3.4 为属性 12 编写属性测试（`logger.test.ts`）
    - **属性 12：消息处理日志包含追踪字段**
    - **验证需求：7.3**

- [x] 4. 检查点 —— 确保所有测试通过，如有疑问请询问用户

- [x] 5. 实现平台适配器接口与注册表

  - [x] 5.1 定义 `IPlatformAdapter` 接口（`src/adapters/interface.ts`）

    - 定义 `ParsedMessage` 类型和 `IPlatformAdapter` 接口
    - _需求：2.1_

  - [x] 5.2 实现 `AdapterRegistry`（`src/adapters/registry.ts`）
    - 实现 `register` 和 `get` 方法
    - _需求：2.5_

- [x] 6. 实现飞书适配器（`src/adapters/feishu.ts`）

  - [x] 6.1 实现飞书签名验证、消息解析与发送

    - 实现 `verifySignature`：使用 `FEISHU_VERIFICATION_TOKEN` 验证请求
    - 实现 `parseMessage`：提取 `senderId`、`sessionId`、`text`；非文本消息返回 `null`
    - 实现 `sendMessage`：调用飞书消息 API 发送文本
    - 处理飞书 challenge 验证请求（需求 1.3）
    - _需求：1.3、1.5、2.2、2.4、2.6_

  - [x] 6.2 为属性 1 编写属性测试（`webhook.test.ts`）

    - **属性 1：无效签名请求被拒绝**
    - **验证需求：1.5、6.5**

  - [x] 6.3 为属性 2 编写属性测试（`adapters.test.ts`）

    - **属性 2：消息解析完整性**
    - **验证需求：2.2、2.3**

  - [x] 6.4 为属性 3 编写属性测试（`adapters.test.ts`）
    - **属性 3：非文本消息被拒绝**
    - **验证需求：2.4**

- [x] 7. 实现企业微信适配器（`src/adapters/wecom.ts`）

  - [x] 7.1 实现企业微信签名验证、消息解析与发送
    - 实现 `verifySignature`：使用 `WECOM_TOKEN` + `WECOM_ENCODING_AES_KEY` 验证
    - 实现 `parseMessage`：解密消息体，提取 `senderId`、`sessionId`、`text`；非文本消息返回 `null`
    - 实现 `sendMessage`：调用企业微信消息 API 发送文本
    - 处理企业微信 URL 验证请求（需求 1.4）
    - _需求：1.4、1.5、2.3、2.4、2.6_

- [x] 8. 检查点 —— 确保所有测试通过，如有疑问请询问用户

- [x] 9. 实现 Session Store（`src/session.ts`）

  - [x] 9.1 实现基于 `Map` 的内存 Session 存储
    - 实现 `ISessionStore` 接口（`get`、`set`、`delete`）
    - _需求：3.2_

- [x] 10. 实现 Executor（`src/executor.ts`）

  - [x] 10.1 实现 CLI 子进程调用与超时控制

    - 使用 `child_process.spawn('claude', ['--print', command])` 执行指令
    - 实时收集 `stdout` 和 `stderr`
    - 通过 `AbortController` + `setTimeout` 实现超时（`CLAUDE_EXEC_TIMEOUT_MS`）
    - 超时时先发 `SIGTERM`，1 秒后发 `SIGKILL`
    - 记录子进程启动/退出日志（含 `pid`、`exitCode`、`durationMs`）
    - _需求：4.1、4.2、4.3、4.4、4.5、4.6_

  - [x] 10.2 为属性 5 编写属性测试（`executor.test.ts`）

    - **属性 5：CLI 输出完整收集**
    - **验证需求：4.2、4.3**

  - [x] 10.3 为属性 6 编写属性测试（`executor.test.ts`）

    - **属性 6：非零退出码产生错误结果**
    - **验证需求：4.6**

  - [x] 10.4 为属性 13 编写属性测试（`executor.test.ts`）
    - **属性 13：CLI 执行日志包含进程信息**
    - **验证需求：7.4**

- [x] 11. 实现 Result Handler（`src/result-handler.ts`）

  - [x] 11.1 实现文本分割与重试发送

    - 实现 `splitMessage(text, limit)`：按字符数分割，每段不超过平台限制
    - 多段时在每段末尾追加"（第 N 条 / 共 M 条）"
    - 实现带重试的 `sendWithRetry`：最多 3 次，间隔 2 秒，失败后记录 ERROR 日志
    - _需求：5.1、5.2、5.3、5.4、5.5_

  - [x] 11.2 为属性 7 编写属性测试（`result-handler.test.ts`）

    - **属性 7：长文本分割不超过平台限制**
    - **验证需求：5.2**

  - [x] 11.3 为属性 8 编写属性测试（`result-handler.test.ts`）
    - **属性 8：分段消息包含序号标注**
    - **验证需求：5.3**

- [x] 12. 实现 Dispatcher（`src/dispatcher.ts`）

  - [x] 12.1 实现指令分发与内置指令处理

    - 实现并发检查：同一 `senderId` 已有任务时拒绝并回复提示
    - 实现 `/reset` 指令：清除 Session 并回复"会话已重置"
    - 实现 `/help` 指令：回复可用指令列表
    - 执行开始时立即发送"正在处理中，请稍候..."
    - 调用 Executor 执行，完成后通过 Result Handler 回传结果
    - 记录消息处理日志（含 `platform`、`userId`、指令摘要、`durationMs`）
    - _需求：3.1、3.2、3.3、3.4、3.5、4.7、5.6、7.3_

  - [x] 12.2 为属性 4 编写属性测试（`dispatcher.test.ts`）
    - **属性 4：并发任务被拒绝**
    - **验证需求：3.5、4.7**

- [x] 13. 检查点 —— 确保所有测试通过，如有疑问请询问用户

- [x] 14. 实现 Fastify 服务入口与路由（`src/index.ts`）

  - [x] 14.1 组装服务并注册所有路由
    - 初始化 Fastify，注册 `POST /webhook/:platform` 路由
    - 路由中查找 Adapter，验签失败返回 401，未注册平台返回 404
    - 注册 `GET /health` 端点，返回运行状态和版本信息
    - 注册飞书和企业微信 Adapter 到 `AdapterRegistry`
    - _需求：1.1、1.2、1.6、2.5、7.2_

- [x] 15. 最终检查点 —— 确保所有测试通过，如有疑问请询问用户

## 备注

- 标有 `*` 的子任务为可选项，可跳过以加快 MVP 交付
- 每个任务均引用具体需求条款以保证可追溯性
- 属性测试使用 `fast-check`，每个属性最少运行 100 次迭代
- 单元测试与属性测试互补，共同保证系统正确性
