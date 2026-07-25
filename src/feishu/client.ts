// 飞书 Lark Client + WSClient 初始化

import { Client, WSClient, EventDispatcher, Domain } from "@larksuiteoapi/node-sdk";
import { config } from "../config";
import { logger } from "../logger";

/** Lark HTTP Client（用于发送消息等 API 调用） */
export const larkClient = new Client({
  appId: config.feishuAppId,
  appSecret: config.feishuAppSecret,
  domain: Domain.Feishu,
});

/** 事件分发器 */
export const eventDispatcher = new EventDispatcher({
  encryptKey: config.feishuEncryptKey || undefined,
});

/** WSClient 实例（WebSocket 长连接，无需公网 IP） */
let wsClient: WSClient | null = null;

/**
 * 启动 WebSocket 连接到飞书。
 * 内部使用 WSClient，自动重连。
 */
export async function startWSClient(): Promise<void> {
  wsClient = new WSClient({
    appId: config.feishuAppId,
    appSecret: config.feishuAppSecret,
    domain: Domain.Feishu,
    autoReconnect: true,
  });

  await wsClient.start({ eventDispatcher });
  logger.info("飞书 WSClient 已启动，等待消息...");
}

/**
 * 关闭 WebSocket 连接。
 */
export function stopWSClient(): void {
  if (wsClient) {
    wsClient.close({ force: true });
    wsClient = null;
    logger.info("飞书 WSClient 已关闭");
  }
}
