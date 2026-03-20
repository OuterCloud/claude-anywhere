# 需求文档

## 简介

Claude Anywhere 是一个消息网关服务，允许用户通过飞书、企业微信等即时通讯平台向服务发送自然语言指令，服务将指令转发给 Claude Code CLI 执行，并将执行结果回传给用户。该服务的核心价值在于打通消息平台与 AI 编程助手之间的通道，让用户无需打开终端即可在熟悉的聊天界面中完成代码任务。

## 词汇表

- **Gateway（消息网关）**：本系统的核心服务，负责接收、路由和回传消息
- **Adapter（平台适配器）**：针对特定消息平台的独立模块，实现统一的平台接口
- **Executor（CLI 执行器）**：通过 `child_process.spawn` 调用 Claude Code CLI 的模块
- **Dispatcher（指令分发器）**：解析用户消息并将其路由到对应执行器的模块
- **Platform（消息平台）**：飞书、企业微信等即时通讯系统
- **Session（会话）**：单个用户与 Claude Code CLI 之间的一次交互上下文
- **Webhook**：消息平台主动推送事件到 Gateway 的 HTTP 回调机制
- **Long Polling**：Gateway 主动轮询消息平台获取新消息的机制

## 需求

### 需求 1：Webhook 接入层

**用户故事：** 作为消息平台管理员，我希望将平台事件推送到 Gateway 的 HTTP 端点，以便系统能实时接收用户消息。

#### 验收标准

1. THE Gateway SHALL 在 `/webhook/:platform` 路径上暴露 HTTP POST 端点，用于接收各平台的事件推送
2. WHEN 收到 Webhook 请求时，THE Gateway SHALL 在 3 秒内返回符合对应平台要求的 HTTP 响应，避免平台重试
3. WHEN 飞书平台发送签名验证请求时，THE Gateway SHALL 使用配置的 `FEISHU_VERIFICATION_TOKEN` 完成验证并返回 challenge 值
4. WHEN 企业微信平台发送签名验证请求时，THE Gateway SHALL 使用配置的 `WECOM_TOKEN` 完成 URL 验证
5. IF Webhook 请求的签名验证失败，THEN THE Gateway SHALL 返回 HTTP 401 状态码并记录告警日志
6. THE Gateway SHALL 支持同时运行飞书和企业微信两个平台的 Webhook 端点

### 需求 2：平台适配器

**用户故事：** 作为开发者，我希望每个消息平台有独立的适配器模块，以便在不影响其他平台的情况下扩展或修改单个平台的集成逻辑。

#### 验收标准

1. THE Adapter SHALL 实现统一的平台接口，包含 `parseMessage`、`sendMessage` 和 `verifySignature` 三个方法
2. THE Feishu_Adapter SHALL 解析飞书消息事件，提取发送者 ID、会话 ID 和消息文本内容
3. THE Wecom_Adapter SHALL 解析企业微信消息事件，提取发送者 ID、会话 ID 和消息文本内容
4. WHEN 收到非文本类型消息（图片、文件等）时，THE Adapter SHALL 回复"暂不支持该消息类型，请发送文字指令"
5. WHERE 新平台需要接入时，THE Gateway SHALL 支持通过实现统一平台接口注册新的 Adapter，无需修改核心路由逻辑
6. THE Adapter SHALL 从环境变量读取平台凭证（Token、Secret、AppID 等），不得在代码中硬编码任何凭证

### 需求 3：指令分发与路由

**用户故事：** 作为用户，我希望发送的消息能被正确解析并路由到 Claude Code CLI，以便我的指令得到执行。

#### 验收标准

1. WHEN 收到用户消息时，THE Dispatcher SHALL 提取消息文本并构造 Claude Code CLI 的调用参数
2. THE Dispatcher SHALL 基于用户 ID 和会话 ID 维护独立的 Session 上下文，使同一用户的连续消息共享会话状态
3. WHEN 用户发送 `/reset` 指令时，THE Dispatcher SHALL 清除该用户的当前 Session 并回复"会话已重置"
4. WHEN 用户发送 `/help` 指令时，THE Dispatcher SHALL 回复包含可用指令列表的帮助文本
5. IF 同一用户已有正在执行的任务，THEN THE Dispatcher SHALL 拒绝新任务并回复"上一条指令仍在执行中，请等待完成后再发送新指令"

### 需求 4：Claude Code CLI 执行器

**用户故事：** 作为用户，我希望我的指令能被可靠地传递给 Claude Code CLI 并获得执行结果，以便完成代码任务。

#### 验收标准

1. THE Executor SHALL 通过 `child_process.spawn` 调用系统中已安装的 `claude` 命令，并传入用户指令作为参数
2. WHEN CLI 进程产生标准输出时，THE Executor SHALL 实时收集输出内容，直到进程退出
3. WHEN CLI 进程产生标准错误输出时，THE Executor SHALL 将错误内容记录到日志并包含在最终回传结果中
4. THE Executor SHALL 为每次 CLI 调用设置超时时间，超时时长通过环境变量 `CLAUDE_EXEC_TIMEOUT_MS` 配置，默认值为 300000 毫秒（5 分钟）
5. IF CLI 进程执行超时，THEN THE Executor SHALL 终止该子进程并向用户回传"任务执行超时，已自动终止"
6. IF CLI 进程以非零退出码退出，THEN THE Executor SHALL 向用户回传包含错误信息的结果，而非静默失败
7. THE Executor SHALL 限制单个用户的并发执行数量不超过 1 个，防止资源耗尽

### 需求 5：结果回传

**用户故事：** 作为用户，我希望 Claude Code CLI 的执行结果能完整地回传到我发送指令的聊天窗口，以便我查看任务输出。

#### 验收标准

1. WHEN CLI 执行完成时，THE Gateway SHALL 通过原始消息平台的 API 将结果发送回对应的会话
2. THE Gateway SHALL 将超过平台单条消息字数限制的结果自动分割为多条消息依次发送；飞书单条消息上限为 4000 字，企业微信单条消息上限为 2048 字
3. WHEN 分割长文本时，THE Gateway SHALL 在每条分段消息末尾标注"（第 N 条 / 共 M 条）"
4. IF 结果回传 API 调用失败，THEN THE Gateway SHALL 最多重试 3 次，每次重试间隔 2 秒
5. IF 3 次重试后仍失败，THEN THE Gateway SHALL 记录错误日志，包含用户 ID、会话 ID 和失败原因
6. WHEN CLI 开始执行时，THE Gateway SHALL 立即向用户发送"正在处理中，请稍候..."的提示消息

### 需求 6：配置与安全

**用户故事：** 作为运维人员，我希望所有敏感配置通过环境变量管理，以便安全地部署和运行服务。

#### 验收标准

1. THE Gateway SHALL 在启动时校验所有必需的环境变量是否存在，缺失时输出明确的错误信息并退出进程
2. THE Gateway SHALL 支持通过 `.env` 文件加载环境变量，用于本地开发环境
3. THE Gateway SHALL 将所有平台凭证（AppID、AppSecret、Token、VerificationToken 等）仅从环境变量读取，不得出现在代码或配置文件中
4. WHEN 记录日志时，THE Gateway SHALL 对日志内容中的 Token、Secret 等敏感字段进行脱敏处理（替换为 `***`）
5. THE Gateway SHALL 对所有 Webhook 端点的请求来源进行签名验证，拒绝未经验证的请求

### 需求 7：可观测性

**用户故事：** 作为运维人员，我希望服务提供结构化日志和健康检查端点，以便监控服务运行状态。

#### 验收标准

1. THE Gateway SHALL 以结构化 JSON 格式输出日志，每条日志包含时间戳、日志级别、请求 ID 和消息内容
2. THE Gateway SHALL 在 `/health` 路径暴露 HTTP GET 端点，返回服务运行状态和版本信息
3. WHEN 处理每条用户消息时，THE Gateway SHALL 记录包含平台名称、用户 ID、指令摘要（前 50 字）和处理耗时的日志
4. WHEN CLI 子进程启动和退出时，THE Gateway SHALL 记录包含进程 ID、退出码和执行耗时的日志
5. THE Gateway SHALL 支持通过环境变量 `LOG_LEVEL` 配置日志级别，默认值为 `info`
