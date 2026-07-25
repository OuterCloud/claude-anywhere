// 飞书事件处理：接收消息、解析、分发

import { config } from "../config";
import { logger } from "../logger";
import { eventDispatcher } from "./client";
import { replyText } from "./message-sender";
import type { ParsedMessage, TextContent } from "./types";

/** 消息处理回调类型 */
export type MessageHandler = (msg: ParsedMessage) => Promise<void>;

/** 当前注册的消息处理器 */
let messageHandler: MessageHandler | null = null;

/** 消息去重：已处理的 message_id 缓存（防止飞书重复投递） */
const processedMessages = new Set<string>();
const MAX_DEDUP_SIZE = 500;

function isDuplicate(messageId: string): boolean {
  if (processedMessages.has(messageId)) return true;
  processedMessages.add(messageId);
  // 防止内存无限增长
  if (processedMessages.size > MAX_DEDUP_SIZE) {
    const first = processedMessages.values().next().value!;
    processedMessages.delete(first);
  }
  return false;
}

/**
 * 注册消息处理回调。
 * 收到有效消息后会调用此回调。
 */
export function onMessage(handler: MessageHandler): void {
  messageHandler = handler;
}

/**
 * 检查用户是否有权限使用 bot。
 * 空白名单表示所有人可用。
 */
function isAuthorized(userId: string): boolean {
  if (config.authorizedUsers.length === 0) return true;
  return config.authorizedUsers.includes(userId) || config.adminUsers.includes(userId);
}

/**
 * 初始化事件订阅。
 * 注册 im.message.receive_v1 事件处理。
 */
export function setupEventHandlers(): void {
  eventDispatcher.register({
    "im.message.receive_v1": async (data) => {
      try {
        const parsed = parseMessageEvent(data);
        if (!parsed) return;

        // 消息去重
        if (isDuplicate(parsed.messageId)) {
          logger.debug({ messageId: parsed.messageId }, "重复消息，跳过");
          return;
        }

        logger.info(
          { userId: parsed.userId, chatId: parsed.chatId, chatType: parsed.chatType },
          "收到飞书消息",
        );

        // 权限检查
        if (!isAuthorized(parsed.userId)) {
          logger.warn({ userId: parsed.userId }, "未授权用户尝试使用 bot");
          await replyText(parsed.messageId, "抱歉，您没有使用此 Bot 的权限。");
          return;
        }

        // 分发给处理器
        if (messageHandler) {
          await messageHandler(parsed);
        } else {
          logger.warn("收到消息但无处理器注册");
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        logger.error({ error: reason }, "处理飞书消息事件异常");
      }
    },
  });
}

/**
 * 解析消息事件数据为 ParsedMessage。
 * 只处理文本消息；非文本类型返回 null。
 */
function parseMessageEvent(data: {
  sender: {
    sender_id?: { open_id?: string; user_id?: string; union_id?: string };
    sender_type: string;
  };
  message: {
    message_id: string;
    chat_id: string;
    chat_type: string;
    message_type: string;
    content: string;
    mentions?: Array<{ key: string; id: { open_id?: string }; name: string }>;
  };
}): ParsedMessage | null {
  const { sender, message } = data;

  // 忽略非用户消息（如 bot 自己发的）
  if (sender.sender_type !== "user") return null;

  const userId = sender.sender_id?.open_id;
  if (!userId) return null;

  // 目前只处理文本消息
  if (message.message_type !== "text") {
    logger.debug({ messageType: message.message_type }, "忽略非文本消息");
    return null;
  }

  // 解析文本内容
  let text: string;
  try {
    const content = JSON.parse(message.content) as TextContent;
    text = content.text ?? "";
  } catch {
    logger.warn({ content: message.content }, "解析消息 content JSON 失败");
    return null;
  }

  // 群聊中检查是否 @了机器人
  const chatType = message.chat_type as "p2p" | "group";
  let mentionsBot = false;
  if (chatType === "group" && message.mentions) {
    // mentions 中包含 bot 的条目（name 通常是 bot 名称）
    // 简单判断：有 mention 就认为是 @ 了 bot（因为只有 @ bot 才会触发事件）
    mentionsBot = message.mentions.length > 0;
    // 清理文本中的 @xxx 标记
    text = text.replace(/@_user_\d+/g, "").trim();
  }

  // 群聊中没有 @ bot 的消息不处理
  if (chatType === "group" && !mentionsBot) return null;

  // 空消息不处理
  if (!text) return null;

  return {
    messageId: message.message_id,
    userId,
    chatId: message.chat_id,
    chatType,
    text,
    mentionsBot,
  };
}
