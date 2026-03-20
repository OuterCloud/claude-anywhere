# 项目概述：Claude Anywhere

## 目标

构建一个消息网关服务，允许用户从任意消息平台（飞书、微信等）向本项目服务发送指令，服务调用 Claude Code CLI 执行任务并将结果回传给用户。

## 核心架构

```
消息平台（飞书 / 微信 / 其他）
        ↓ webhook / long polling
    消息网关服务
        ↓
    指令解析 & 路由
        ↓
    Claude Code CLI 执行器
        ↓
    结果回传给消息平台
```

## 核心组件

- webhook 服务：接收各消息平台的事件推送
- 消息路由层：解析用户指令，决定调用方式
- Claude Code CLI 调用器：通过子进程执行 `claude` 命令
- 回调层：将执行结果发回给对应平台和用户

## 技术栈

- 运行时：Node.js
- 框架：Fastify
- Claude Code CLI：通过 `child_process.spawn` 调用
- 消息平台：飞书（优先），企业微信（次之）

## 开发规范

- 使用 TypeScript
- 每个消息平台适配器独立模块，统一接口
- 敏感配置（token、secret）通过环境变量管理，不得硬编码
- 子进程调用需要做超时和错误处理
- 回传消息需要处理长文本截断（各平台有字数限制）
