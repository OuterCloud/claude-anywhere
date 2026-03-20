// 服务端入口（部署到公司服务器）：HTTP + Web UI，接收任务写入 Redis，查询结果

import { randomUUID } from "crypto";
import { readFile } from "fs/promises";
import path from "path";

import fastifyStatic from "@fastify/static";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import Fastify from "fastify";

import { requireAuth } from "./auth";
import { config } from "./config";
import { logger } from "./logger";
import type { Task } from "./queue";
import { taskQueue } from "./queue";

/** 应用版本号 */
const APP_VERSION = "1.0.0";

/** 提交任务的请求体 */
interface SubmitTaskBody {
  text: string;
}

/**
 * 构建并配置 Fastify 实例，注册所有路由。
 *
 * @returns 配置完成的 Fastify 实例
 */
export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false });

  // ── 静态文件服务：HTML / CSS / JS ──────────────────────────────────────────
  const publicDir = path.join(__dirname, "public");
  void app.register(fastifyStatic, { root: publicDir, prefix: "/", list: false });

  // ── 公开路由（无需登录）────────────────────────────────────────────────────

  app.get("/health", async (_req: FastifyRequest, reply: FastifyReply) => {
    await reply.send({
      status: "ok",
      version: APP_VERSION,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  });

  // ── 需要登录的路由 ─────────────────────────────────────────────────────────

  app.post<{ Body: SubmitTaskBody }>(
    "/tasks",
    { preHandler: requireAuth },
    async (req: FastifyRequest<{ Body: SubmitTaskBody }>, reply: FastifyReply) => {
      const { text } = req.body ?? {};
      if (typeof text !== "string" || !text.trim()) {
        await reply.status(400).send({ error: "text 不能为空" });
        return;
      }

      const task: Task = {
        id: randomUUID(),
        text: text.trim(),
        createdAt: new Date().toISOString(),
      };

      try {
        await taskQueue.enqueue(task);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        await reply.status(503).send({ error: reason });
        return;
      }
      await reply.status(201).send({ taskId: task.id });
    },
  );

  app.get<{ Params: { id: string } }>(
    "/tasks/:id/result",
    { preHandler: requireAuth },
    async (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      const result = await taskQueue.getResult(req.params.id);
      if (!result) {
        await reply.status(404).send({ error: "结果不存在或已过期" });
        return;
      }
      await reply.send(result);
    },
  );

  // GET /history —— 获取历史记录，支持分页
  app.get<{ Querystring: { limit?: string; offset?: string } }>(
    "/history",
    { preHandler: requireAuth },
    async (
      req: FastifyRequest<{ Querystring: { limit?: string; offset?: string } }>,
      reply: FastifyReply,
    ) => {
      const limit = Math.min(parseInt(req.query.limit ?? "10", 10) || 10, 100);
      const offset = Math.max(parseInt(req.query.offset ?? "0", 10) || 0, 0);
      const history = await taskQueue.getHistory(limit, offset);
      await reply.send(history);
    },
  );

  // DELETE /history —— 清空历史记录
  app.delete(
    "/history",
    { preHandler: requireAuth },
    async (_req: FastifyRequest, reply: FastifyReply) => {
      await taskQueue.clearHistory();
      await reply.status(204).send();
    },
  );

  // GET /projects —— 从本地配置文件加载项目和快捷指令
  app.get(
    "/projects",
    { preHandler: requireAuth },
    async (_req: FastifyRequest, reply: FastifyReply) => {
      try {
        const raw = await readFile(config.projectsFile, "utf-8");
        const data = JSON.parse(raw) as { projects: unknown[]; commands: unknown[] };
        await reply.send(data);
      } catch {
        // 配置文件不存在时返回空数据
        await reply.send({ projects: [], commands: [] });
      }
    },
  );

  return app;
}

/**
 * 启动 HTTP 服务端。
 */
async function start(): Promise<void> {
  await taskQueue.connect();

  const app = buildApp();

  try {
    await app.listen({ port: config.port, host: "0.0.0.0" });
    logger.info({ port: config.port }, `服务端已启动，监听端口 ${config.port}`);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    logger.error({ reason }, "服务端启动失败");
    process.exit(1);
  }

  // eslint-disable-next-line no-console -- 启动指引需要直接输出到终端
  console.log([
    "",
    "  ┌─────────────────────────────────────────────┐",
    "  │  Claude Anywhere · 服务端                    │",
    "  ├─────────────────────────────────────────────┤",
    `  │  Web UI：http://0.0.0.0:${config.port}`.padEnd(47) + "│",
    `  │  健康检查：http://0.0.0.0:${config.port}/health`.padEnd(47) + "│",
    "  ├─────────────────────────────────────────────┤",
    "  │  手机连接 VPN 后访问 Web UI 即可下发任务     │",
    "  └─────────────────────────────────────────────┘",
    "",
  ].join("\n"));
}

if (process.env["NODE_ENV"] !== "test") {
  start().catch((err: unknown) => {
    const reason = err instanceof Error ? err.message : String(err);
    // eslint-disable-next-line no-console -- 启动失败时 logger 可能未就绪
    console.error("启动异常:", reason);
    process.exit(1);
  });
}
