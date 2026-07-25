// 飞书消息发送：文本回复、卡片、更新卡片

import { larkClient } from "./client";
import { logger } from "../logger";
import type { MessageCard } from "./types";

/** 飞书消息长度限制（字符数），超出需分段 */
const MAX_TEXT_LENGTH = 4000;

/**
 * 回复指定消息（文本）。
 * @param messageId 要回复的消息 ID
 * @param text 回复文本
 */
export async function replyText(messageId: string, text: string): Promise<string | undefined> {
  const segments = splitText(text, MAX_TEXT_LENGTH);

  let firstReplyId: string | undefined;
  for (const segment of segments) {
    const resp = await larkClient.im.message.reply({
      data: {
        content: JSON.stringify({ text: segment }),
        msg_type: "text",
      },
      path: { message_id: messageId },
    });

    if (resp.code !== 0) {
      logger.error({ code: resp.code, msg: resp.msg }, "飞书回复消息失败");
      return undefined;
    }
    if (!firstReplyId) {
      firstReplyId = resp.data?.message_id;
    }
  }

  return firstReplyId;
}

/**
 * 向会话发送文本消息。
 * @param chatId 会话 ID
 * @param text 消息文本
 */
export async function sendText(chatId: string, text: string): Promise<string | undefined> {
  const segments = splitText(text, MAX_TEXT_LENGTH);

  let firstMsgId: string | undefined;
  for (const segment of segments) {
    const resp = await larkClient.im.message.create({
      data: {
        receive_id: chatId,
        msg_type: "text",
        content: JSON.stringify({ text: segment }),
      },
      params: { receive_id_type: "chat_id" },
    });

    if (resp.code !== 0) {
      logger.error({ code: resp.code, msg: resp.msg }, "飞书发送消息失败");
      return undefined;
    }
    if (!firstMsgId) {
      firstMsgId = resp.data?.message_id;
    }
  }

  return firstMsgId;
}

/**
 * 向会话发送消息卡片。
 * @param chatId 会话 ID
 * @param card 卡片结构
 * @returns 发送的消息 ID（用于后续更新）
 */
export async function sendCard(chatId: string, card: MessageCard): Promise<string | undefined> {
  const resp = await larkClient.im.message.create({
    data: {
      receive_id: chatId,
      msg_type: "interactive",
      content: JSON.stringify(card),
    },
    params: { receive_id_type: "chat_id" },
  });

  if (resp.code !== 0) {
    logger.error({ code: resp.code, msg: resp.msg }, "飞书发送卡片失败");
    return undefined;
  }
  return resp.data?.message_id;
}

/**
 * 回复消息卡片。
 * @param messageId 要回复的消息 ID
 * @param card 卡片结构
 * @returns 回复的消息 ID
 */
export async function replyCard(messageId: string, card: MessageCard): Promise<string | undefined> {
  const resp = await larkClient.im.message.reply({
    data: {
      content: JSON.stringify(card),
      msg_type: "interactive",
    },
    path: { message_id: messageId },
  });

  if (resp.code !== 0) {
    logger.error({ code: resp.code, msg: resp.msg }, "飞书回复卡片失败");
    return undefined;
  }
  return resp.data?.message_id;
}

/**
 * 更新已发送的消息内容（用于更新「思考中...」卡片）。
 * 注意：飞书 update API 目前仅支持文本和富文本，卡片需使用 patch 接口。
 * 这里使用 update 作为基础实现，后续可根据需要增加 patch 支持。
 * @param messageId 要更新的消息 ID
 * @param text 新的文本内容
 */
export async function updateMessage(messageId: string, text: string): Promise<boolean> {
  const resp = await larkClient.im.message.update({
    data: {
      msg_type: "text",
      content: JSON.stringify({ text }),
    },
    path: { message_id: messageId },
  });

  if (resp.code !== 0) {
    logger.error({ code: resp.code, msg: resp.msg }, "飞书更新消息失败");
    return false;
  }
  return true;
}

/**
 * 构建「思考中」卡片。
 */
export function buildThinkingCard(title?: string): MessageCard {
  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: title ?? "Processing..." },
      template: "blue",
    },
    elements: [
      { tag: "div", text: { tag: "lark_md", content: "Thinking..." } },
    ],
  };
}

/**
 * 构建结果卡片。
 */
export function buildResultCard(content: string, title?: string): MessageCard {
  return {
    config: { wide_screen_mode: true },
    header: {
      title: { tag: "plain_text", content: title ?? "Done" },
      template: "green",
    },
    elements: [
      { tag: "div", text: { tag: "lark_md", content } },
    ],
  };
}

/**
 * 将长文本分段，避免超过飞书消息长度限制。
 */
function splitText(text: string, maxLength: number): string[] {
  if (text.length <= maxLength) return [text];

  const segments: string[] = [];
  let remaining = text;
  while (remaining.length > 0) {
    // 尝试在换行处断开
    let cutPoint = remaining.lastIndexOf("\n", maxLength);
    if (cutPoint <= 0) cutPoint = maxLength;
    segments.push(remaining.slice(0, cutPoint));
    remaining = remaining.slice(cutPoint);
  }
  return segments;
}
