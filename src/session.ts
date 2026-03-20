// SessionStore：基于 Map 的内存会话存储

/**
 * 表示单个用户与 Claude Code CLI 之间的一次交互会话。
 */
export interface Session {
  /** 用户唯一标识符 */
  readonly userId: string;
  /** 会话唯一标识符（群聊 ID 或私聊 ID） */
  readonly sessionId: string;
  /** 当前是否有任务正在执行 */
  readonly isExecuting: boolean;
  /** 会话创建时间 */
  readonly createdAt: Date;
}

/**
 * Session 存储接口，定义对会话数据的基本读写操作。
 * 以用户 ID 为键，支持获取、设置和删除会话。
 */
export interface ISessionStore {
  /**
   * 根据用户 ID 获取对应的会话。
   *
   * @param userId 用户唯一标识符
   * @returns 对应的 Session，若不存在则返回 undefined
   */
  get(userId: string): Session | undefined;

  /**
   * 设置或更新指定用户的会话。
   *
   * @param userId 用户唯一标识符
   * @param session 要存储的会话对象
   */
  set(userId: string, session: Session): void;

  /**
   * 删除指定用户的会话。
   *
   * @param userId 用户唯一标识符
   */
  delete(userId: string): void;
}

/**
 * 基于内存 `Map` 的 Session 存储实现。
 * 适用于单进程部署场景，无需持久化。
 */
export class MemorySessionStore implements ISessionStore {
  private readonly store: Map<string, Session> = new Map();

  /**
   * 根据用户 ID 获取对应的会话。
   *
   * @param userId 用户唯一标识符
   * @returns 对应的 Session，若不存在则返回 undefined
   */
  get(userId: string): Session | undefined {
    return this.store.get(userId);
  }

  /**
   * 设置或更新指定用户的会话。
   *
   * @param userId 用户唯一标识符
   * @param session 要存储的会话对象
   */
  set(userId: string, session: Session): void {
    this.store.set(userId, session);
  }

  /**
   * 删除指定用户的会话。
   *
   * @param userId 用户唯一标识符
   */
  delete(userId: string): void {
    this.store.delete(userId);
  }
}

/** 全局单例 Session 存储，供 Dispatcher 等模块共享使用 */
export const sessionStore: ISessionStore = new MemorySessionStore();
