// HTTP Bearer Token 鉴权

import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from "fastify";

import { config } from "./config";
import { logger } from "./logger";

/**
 * 解析 Authorization: Bearer <token> 头，返回 token 字符串。
 *
 * @param authHeader Authorization 请求头值
 * @returns token 字符串，格式非法时返回 null
 */
function parseBearerToken(authHeader: string): string | null {
  if (!authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

/**
 * Fastify 鉴权钩子：校验 Bearer token，失败时返回 401。
 * 挂载到需要保护的路由上。
 */
export const requireAuth: preHandlerAsyncHookHandler = async (
  req: FastifyRequest,
  reply: FastifyReply,
) => {
  const authHeader = req.headers["authorization"] ?? "";
  const token = parseBearerToken(authHeader);

  if (token !== config.authToken) {
    logger.warn({ ip: req.ip, url: req.url }, "Bearer token 校验失败");
    await reply.status(401).send({ error: "未授权" });
  }
};
