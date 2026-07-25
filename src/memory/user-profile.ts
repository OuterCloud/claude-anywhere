// 用户画像与偏好管理

import { getDb } from "./database";

export interface UserProfile {
  id: string;
  name: string | null;
  permissions: "full" | "readonly" | "admin";
  preferences: Record<string, unknown>;
  firstSeenAt: string;
  lastActiveAt: string;
}

/**
 * 查找或创建用户。
 * 如果用户不存在则自动创建。
 */
export function getOrCreateUser(userId: string, name?: string): UserProfile {
  const db = getDb();
  const now = new Date().toISOString();

  const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as {
    id: string;
    name: string | null;
    permissions: string;
    preferences: string;
    first_seen_at: string;
    last_active_at: string;
  } | undefined;

  if (existing) {
    // 更新最后活跃时间
    db.prepare("UPDATE users SET last_active_at = ? WHERE id = ?").run(now, userId);
    return {
      id: existing.id,
      name: existing.name,
      permissions: existing.permissions as UserProfile["permissions"],
      preferences: JSON.parse(existing.preferences) as Record<string, unknown>,
      firstSeenAt: existing.first_seen_at,
      lastActiveAt: now,
    };
  }

  // 创建新用户
  db.prepare(
    "INSERT INTO users (id, name, permissions, preferences, first_seen_at, last_active_at) VALUES (?, ?, 'full', '{}', ?, ?)",
  ).run(userId, name ?? null, now, now);

  return {
    id: userId,
    name: name ?? null,
    permissions: "full",
    preferences: {},
    firstSeenAt: now,
    lastActiveAt: now,
  };
}

/**
 * 更新用户偏好。
 */
export function updateUserPreferences(userId: string, preferences: Record<string, unknown>): void {
  const db = getDb();
  db.prepare("UPDATE users SET preferences = ? WHERE id = ?").run(
    JSON.stringify(preferences),
    userId,
  );
}

/**
 * 更新用户权限。
 */
export function updateUserPermissions(userId: string, permissions: UserProfile["permissions"]): void {
  const db = getDb();
  db.prepare("UPDATE users SET permissions = ? WHERE id = ?").run(permissions, userId);
}
