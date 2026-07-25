// Feature: memory-system (SQLite)
// 覆盖 user-profile / conversation / knowledge 三个存储模块的 CRUD 与查询逻辑
// 使用 test-setup 中配置的 :memory: 数据库，每个用例前清空表以保证隔离

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { closeDb, getDb } from "./database";
import {
  addMessage,
  closeConversation,
  createConversation,
  getActiveConversation,
  getRecentMessages,
  getUserRecentHistory,
  updateConversationSessionId,
} from "./conversation";
import {
  addKnowledge,
  getKnowledgeByCategory,
  getKnowledgeSummary,
  searchKnowledge,
} from "./knowledge";
import {
  getOrCreateUser,
  updateUserPermissions,
  updateUserPreferences,
} from "./user-profile";

/** 清空所有表，保证用例间互不干扰。 */
function clearTables(): void {
  const db = getDb();
  db.exec("DELETE FROM messages; DELETE FROM conversations; DELETE FROM users; DELETE FROM knowledge;");
}

beforeEach(() => {
  clearTables();
});

afterAll(() => {
  closeDb();
});

describe("user-profile", () => {
  it("应该创建带默认值的新用户 当用户首次出现时", () => {
    const user = getOrCreateUser("ou_alice", "Alice");
    expect(user.id).toBe("ou_alice");
    expect(user.name).toBe("Alice");
    expect(user.permissions).toBe("full");
    expect(user.preferences).toEqual({});
  });

  it("应该返回已存在用户 当同一 id 再次调用时", () => {
    const first = getOrCreateUser("ou_bob", "Bob");
    const second = getOrCreateUser("ou_bob");
    expect(second.id).toBe("ou_bob");
    expect(second.name).toBe("Bob");
    expect(second.firstSeenAt).toBe(first.firstSeenAt);
  });

  it("应该持久化偏好设置 当调用 updateUserPreferences 时", () => {
    getOrCreateUser("ou_carol");
    updateUserPreferences("ou_carol", { lang: "zh", theme: "dark" });
    const reloaded = getOrCreateUser("ou_carol");
    expect(reloaded.preferences).toEqual({ lang: "zh", theme: "dark" });
  });

  it("应该持久化权限变更 当调用 updateUserPermissions 时", () => {
    getOrCreateUser("ou_dave");
    updateUserPermissions("ou_dave", "readonly");
    const reloaded = getOrCreateUser("ou_dave");
    expect(reloaded.permissions).toBe("readonly");
  });
});

describe("conversation", () => {
  it("应该创建并检索活跃会话 当创建后立即查询时", () => {
    const created = createConversation("ou_u1", "chat_1");
    const active = getActiveConversation("ou_u1", "chat_1");
    expect(active).not.toBeNull();
    expect(active?.id).toBe(created.id);
    expect(active?.status).toBe("active");
  });

  it("应该返回 null 当会话已关闭时", () => {
    const created = createConversation("ou_u2", "chat_2");
    closeConversation(created.id);
    expect(getActiveConversation("ou_u2", "chat_2")).toBeNull();
  });

  it("应该更新 agent session id 当调用 updateConversationSessionId 时", () => {
    const created = createConversation("ou_u3", "chat_3");
    updateConversationSessionId(created.id, "sess-xyz");
    const active = getActiveConversation("ou_u3", "chat_3");
    expect(active?.agentSessionId).toBe("sess-xyz");
  });

  it("应该按时间顺序返回消息并遵守 limit 当调用 getRecentMessages 时", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      const conv = createConversation("ou_u4", "chat_4");
      vi.setSystemTime(new Date("2026-01-01T00:00:01.000Z"));
      addMessage(conv.id, "user", "m1");
      vi.setSystemTime(new Date("2026-01-01T00:00:02.000Z"));
      addMessage(conv.id, "assistant", "m2");
      vi.setSystemTime(new Date("2026-01-01T00:00:03.000Z"));
      addMessage(conv.id, "user", "m3");

      const all = getRecentMessages(conv.id, 10);
      expect(all.map((m) => m.content)).toEqual(["m1", "m2", "m3"]);

      const limited = getRecentMessages(conv.id, 2);
      expect(limited).toHaveLength(2);
      // limit 取最近的 2 条，再按时间正序返回
      expect(limited.map((m) => m.content)).toEqual(["m2", "m3"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("应该返回包含消息内容的历史摘要 当调用 getUserRecentHistory 时", () => {
    const conv = createConversation("ou_u5", "chat_5");
    addMessage(conv.id, "user", "如何部署服务");
    const history = getUserRecentHistory("ou_u5");
    expect(history).toContain("最近对话历史");
    expect(history).toContain("如何部署服务");
  });

  it("应该返回空字符串 当用户无任何对话时", () => {
    expect(getUserRecentHistory("ou_nobody")).toBe("");
  });
});

describe("knowledge", () => {
  it("应该按分类检索知识 当添加后按 category 查询时", () => {
    addKnowledge("project", "部署流程", "使用 service.sh 启动", ["deploy"]);
    addKnowledge("solution", "修复 X", "重启即可");

    const projects = getKnowledgeByCategory("project");
    expect(projects).toHaveLength(1);
    expect(projects[0].title).toBe("部署流程");
    expect(projects[0].tags).toEqual(["deploy"]);
  });

  it("应该按标题或内容模糊匹配 当调用 searchKnowledge 时", () => {
    addKnowledge("solution", "Redis 连接超时", "检查 REDIS_HOST 配置");
    addKnowledge("project", "无关条目", "其他内容");

    const byTitle = searchKnowledge("Redis");
    expect(byTitle).toHaveLength(1);
    expect(byTitle[0].title).toBe("Redis 连接超时");

    const byContent = searchKnowledge("REDIS_HOST");
    expect(byContent).toHaveLength(1);
  });

  it("应该在摘要中包含知识标题 当调用 getKnowledgeSummary 时", () => {
    addKnowledge("team", "值班安排", "每周轮换");
    const summary = getKnowledgeSummary();
    expect(summary).toContain("已学习的知识");
    expect(summary).toContain("值班安排");
  });

  it("应该返回空字符串 当没有任何知识时", () => {
    expect(getKnowledgeSummary()).toBe("");
  });
});
