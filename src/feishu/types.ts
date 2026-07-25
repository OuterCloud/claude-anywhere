// 飞书相关类型定义

/** 飞书消息事件中的发送者信息 */
export interface FeishuSender {
  sender_id: {
    open_id: string;
    user_id?: string;
    union_id?: string;
  };
  sender_type: string;
  tenant_key: string;
}

/** 飞书消息事件中的消息体 */
export interface FeishuMessage {
  message_id: string;
  root_id?: string;
  parent_id?: string;
  create_time: string;
  chat_id: string;
  chat_type: "p2p" | "group";
  message_type: string;
  content: string; // JSON string
}

/** im.message.receive_v1 事件的数据结构 */
export interface MessageReceiveEvent {
  sender: FeishuSender;
  message: FeishuMessage;
}

/** 解析后的用户消息 */
export interface ParsedMessage {
  /** 消息 ID */
  messageId: string;
  /** 发送者 open_id */
  userId: string;
  /** 会话 ID */
  chatId: string;
  /** 会话类型 */
  chatType: "p2p" | "group";
  /** 消息文本内容 */
  text: string;
  /** 是否 @了机器人（群聊中） */
  mentionsBot: boolean;
}

/** 飞书文本消息 content JSON */
export interface TextContent {
  text: string;
}

/** 飞书消息卡片结构 */
export interface MessageCard {
  config?: {
    wide_screen_mode?: boolean;
  };
  header?: {
    title: {
      tag: "plain_text";
      content: string;
    };
    template?: string;
  };
  elements: CardElement[];
}

/** 卡片元素 */
export type CardElement =
  | { tag: "div"; text: { tag: "lark_md"; content: string } }
  | { tag: "hr" }
  | { tag: "note"; elements: Array<{ tag: "plain_text"; content: string }> };
